// Package embedded provides a five-minute in-memory hot tier backed by
// time-bucketed VictoriaMetrics stores. It runs in the ESInspector process and
// does not require a separately installed database service.
package embedded

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/VictoriaMetrics/VictoriaMetrics/lib/prompb"
	"github.com/VictoriaMetrics/VictoriaMetrics/lib/querytracer"
	vmstorage "github.com/VictoriaMetrics/VictoriaMetrics/lib/storage"
	"github.com/sdevit/esinspector/internal/domain"
)

const (
	defaultHotWindow = 5 * time.Minute
	bucketDuration   = 5 * time.Minute
	maxHotSamples    = 100_000
	maxSeries        = 100_000
	precisionBits    = 64
)

var (
	storageConfigOnce sync.Once
	storageConfigErr  error
)

type Store struct {
	mu           sync.Mutex
	root         string
	active       *vmstorage.Storage
	activeBucket int64
	hot          []domain.PerformanceSample
	hotWindow    time.Duration
	retention    time.Duration
	closed       bool
}

// Open opens the embedded TSDB root. Historical samples are stored in
// independent five-minute TSDB directories so expired data can be reclaimed
// by deleting complete buckets instead of relying on monthly TSDB partitions.
func Open(path string, retention time.Duration) (_ *Store, err error) {
	if retention < defaultHotWindow {
		retention = defaultHotWindow
	}
	if retention > 6*time.Hour {
		retention = 6 * time.Hour
	}
	if path == "" {
		return nil, errors.New("performance metrics directory is required")
	}
	if err = os.MkdirAll(path, 0700); err != nil {
		return nil, fmt.Errorf("create performance metrics directory: %w", err)
	}
	if err = os.Chmod(path, 0700); err != nil {
		return nil, fmt.Errorf("secure performance metrics directory: %w", err)
	}
	if err = configureVMStorage(); err != nil {
		return nil, err
	}

	store := &Store{root: path, hotWindow: defaultHotWindow, retention: retention, hot: make([]domain.PerformanceSample, 0, 1024)}
	if err = store.pruneExpiredBuckets(time.Now()); err != nil {
		return nil, err
	}
	store.activeBucket = bucketID(time.Now())
	store.active, err = openVMStorage(store.bucketPath(store.activeBucket), retention)
	if err != nil {
		return nil, err
	}
	return store, nil
}

func configureVMStorage() error {
	storageConfigOnce.Do(func() {
		// lib/storage derives one internal cache size from memory.Allowed(). Keep
		// that budget small for a desktop/inspection process, and cap the caches
		// for which VictoriaMetrics exposes explicit setters.
		if flag.Lookup("memory.allowedBytes") == nil {
			storageConfigErr = errors.New("VictoriaMetrics memory.allowedBytes flag is unavailable")
			return
		}
		if err := flag.Set("memory.allowedBytes", "64MiB"); err != nil {
			storageConfigErr = fmt.Errorf("configure VictoriaMetrics memory budget: %w", err)
			return
		}
		if loggerFlag := flag.Lookup("loggerLevel"); loggerFlag != nil && loggerFlag.Value.String() == "INFO" {
			loggerExplicit := false
			flag.Visit(func(item *flag.Flag) {
				if item.Name == "loggerLevel" {
					loggerExplicit = true
				}
			})
			if !loggerExplicit {
				if err := flag.Set("loggerLevel", "WARN"); err != nil {
					storageConfigErr = fmt.Errorf("configure VictoriaMetrics log level: %w", err)
					return
				}
			}
		}
		vmstorage.SetTSIDCacheSize(8 << 20)
		vmstorage.SetMetricNameCacheSize(4 << 20)
		vmstorage.SetMetricNamesStatsCacheSize(1 << 20)
		vmstorage.SetMetadataStorageSize(1 << 20)
	})
	return storageConfigErr
}

func openVMStorage(path string, retention time.Duration) (_ *vmstorage.Storage, err error) {
	if err = os.MkdirAll(path, 0700); err != nil {
		return nil, fmt.Errorf("create embedded TSDB bucket: %w", err)
	}
	if err = os.Chmod(path, 0700); err != nil {
		return nil, fmt.Errorf("secure embedded TSDB bucket: %w", err)
	}
	defer func() {
		if recovered := recover(); recovered != nil {
			err = fmt.Errorf("open embedded VictoriaMetrics bucket: %v", recovered)
		}
	}()
	st := vmstorage.MustOpenStorage(path, vmstorage.OpenOptions{
		Retention:       retention,
		FutureRetention: 48 * time.Hour,
	})
	return st, nil
}

func closeVMStorage(st *vmstorage.Storage) (err error) {
	if st == nil {
		return nil
	}
	defer func() {
		if recovered := recover(); recovered != nil {
			err = fmt.Errorf("close embedded VictoriaMetrics bucket: %v", recovered)
		}
	}()
	st.MustClose()
	return nil
}

func bucketID(at time.Time) int64 { return at.Unix() / int64(bucketDuration.Seconds()) }

func (s *Store) bucketPath(bucket int64) string {
	return filepath.Join(s.root, fmt.Sprintf("bucket-%d", bucket))
}

// pruneExpiredBuckets deletes only complete five-minute buckets older than
// retention. The remaining partial bucket is query-filtered to the exact cutoff,
// so disk reclamation can lag by at most one bucket without leaking old data.
func (s *Store) pruneExpiredBuckets(now time.Time) error {
	cutoffBucket := bucketID(now.Add(-s.retention))
	entries, err := os.ReadDir(s.root)
	if err != nil {
		return fmt.Errorf("list performance metric buckets: %w", err)
	}
	for _, entry := range entries {
		if !entry.IsDir() || !strings.HasPrefix(entry.Name(), "bucket-") {
			continue
		}
		bucket, parseErr := strconv.ParseInt(strings.TrimPrefix(entry.Name(), "bucket-"), 10, 64)
		if parseErr != nil || bucket >= cutoffBucket || bucket == s.activeBucket {
			continue
		}
		if err = os.RemoveAll(filepath.Join(s.root, entry.Name())); err != nil {
			return fmt.Errorf("remove expired performance bucket %q: %w", entry.Name(), err)
		}
	}
	return nil
}

// PerformanceRetention reports the configured on-disk history window.
func (s *Store) PerformanceRetention() time.Duration { return s.retention }

func (s *Store) rotateActiveBucket(now time.Time) error {
	current := bucketID(now)
	if current == s.activeBucket && s.active != nil {
		return nil
	}
	if err := closeVMStorage(s.active); err != nil {
		return err
	}
	s.active = nil
	active, err := openVMStorage(s.bucketPath(current), s.retention)
	if err != nil {
		return err
	}
	s.active = active
	s.activeBucket = current
	return nil
}

func (s *Store) Close() (err error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed {
		return nil
	}
	s.closed = true
	err = closeVMStorage(s.active)
	s.active = nil
	if err != nil {
		return err
	}
	s.activeBucket = -1
	return s.pruneExpiredBuckets(time.Now())
}

func metricLabels(metric string, sample domain.PerformanceSample, dimension, value string) []prompb.Label {
	labels := []prompb.Label{
		{Name: "__name__", Value: metric},
		{Name: "cluster_id", Value: strconv.FormatInt(sample.ClusterID, 10)},
		{Name: "node_id", Value: sample.NodeID},
		{Name: "node_name", Value: sample.NodeName},
	}
	if dimension != "" {
		labels = append(labels, prompb.Label{Name: dimension, Value: value})
	}
	return labels
}

func appendRow(rows *[]vmstorage.MetricRow, metric string, sample domain.PerformanceSample, value float64, dimension, label string) {
	if value < 0 || math.IsNaN(value) || math.IsInf(value, 0) {
		return
	}
	*rows = append(*rows, vmstorage.MetricRow{
		MetricNameRaw: vmstorage.MarshalMetricNameRaw(nil, metricLabels(metric, sample, dimension, label)),
		Timestamp:     sample.ObservedAt.UnixMilli(),
		Value:         value,
	})
}

func appendMapRows(rows *[]vmstorage.MetricRow, metric string, sample domain.PerformanceSample, values map[string]int64, dimension string) {
	keys := make([]string, 0, len(values))
	for key := range values {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	for _, key := range keys {
		if values[key] < 0 {
			continue
		}
		appendRow(rows, metric, sample, float64(values[key]), dimension, key)
	}
}

func sampleHasMetrics(sample domain.PerformanceSample) bool {
	hasCounter := func(values map[string]int64) bool {
		for _, value := range values {
			if value >= 0 {
				return true
			}
		}
		return false
	}
	fsIO := sample.FSIOAvailable && (sample.FSReadOperations >= 0 || sample.FSReadBytes >= 0 || sample.FSWriteOperations >= 0 || sample.FSWriteBytes >= 0)
	return sample.CPUPercent >= 0 || sample.HeapUsedPercent >= 0 || sample.HeapUsedBytes >= 0 || sample.HeapMaxBytes >= 0 || hasCounter(sample.GCCount) || hasCounter(sample.GCTimeMillis) || hasCounter(sample.SearchQueryTotal) || hasCounter(sample.SearchQueryTimeMillis) || hasCounter(sample.IndexingTotal) || hasCounter(sample.IndexingTimeMillis) || hasCounter(sample.ThreadPoolQueue) || hasCounter(sample.ThreadPoolActive) || hasCounter(sample.ThreadPoolRejected) || fsIO || (sample.FSAvailable && sample.FSAvailableBytes >= 0)
}

func sampleRows(samples []domain.PerformanceSample) []vmstorage.MetricRow {
	rows := make([]vmstorage.MetricRow, 0, len(samples)*12)
	for _, sample := range samples {
		if sample.ClusterID <= 0 || sample.NodeID == "" || sample.ObservedAt.IsZero() {
			continue
		}
		if sample.CPUPercent >= 0 {
			appendRow(&rows, "esinspector_node_cpu_percent", sample, sample.CPUPercent, "", "")
		}
		appendRow(&rows, "esinspector_node_jvm_heap_used_percent", sample, sample.HeapUsedPercent, "", "")
		appendRow(&rows, "esinspector_node_jvm_heap_used_bytes", sample, float64(sample.HeapUsedBytes), "", "")
		appendRow(&rows, "esinspector_node_jvm_heap_max_bytes", sample, float64(sample.HeapMaxBytes), "", "")
		appendMapRows(&rows, "esinspector_node_jvm_gc_collection_count_total", sample, sample.GCCount, "collector")
		appendMapRows(&rows, "esinspector_node_jvm_gc_collection_time_millis_total", sample, sample.GCTimeMillis, "collector")
		appendMapRows(&rows, "esinspector_node_search_query_total", sample, sample.SearchQueryTotal, "scope")
		appendMapRows(&rows, "esinspector_node_search_query_time_millis_total", sample, sample.SearchQueryTimeMillis, "scope")
		appendMapRows(&rows, "esinspector_node_indexing_total", sample, sample.IndexingTotal, "scope")
		appendMapRows(&rows, "esinspector_node_indexing_time_millis_total", sample, sample.IndexingTimeMillis, "scope")
		appendMapRows(&rows, "esinspector_node_thread_pool_queue", sample, sample.ThreadPoolQueue, "pool")
		appendMapRows(&rows, "esinspector_node_thread_pool_active", sample, sample.ThreadPoolActive, "pool")
		appendMapRows(&rows, "esinspector_node_thread_pool_rejected_total", sample, sample.ThreadPoolRejected, "pool")
		if sample.FSIOAvailable {
			appendRow(&rows, "esinspector_node_fs_read_operations_total", sample, float64(sample.FSReadOperations), "", "")
			appendRow(&rows, "esinspector_node_fs_read_bytes_total", sample, float64(sample.FSReadBytes), "", "")
			appendRow(&rows, "esinspector_node_fs_write_operations_total", sample, float64(sample.FSWriteOperations), "", "")
			appendRow(&rows, "esinspector_node_fs_write_bytes_total", sample, float64(sample.FSWriteBytes), "", "")
		}
		if sample.FSAvailable {
			appendRow(&rows, "esinspector_node_fs_available_bytes", sample, float64(sample.FSAvailableBytes), "", "")
		}
	}
	return rows
}

func writeRows(st *vmstorage.Storage, rows []vmstorage.MetricRow) error {
	if len(rows) == 0 {
		return nil
	}
	var before, after vmstorage.Metrics
	st.UpdateMetrics(&before)
	st.AddRows(rows, precisionBits)
	st.UpdateMetrics(&after)
	if after.RowsReceivedTotal-before.RowsReceivedTotal != uint64(len(rows)) || after.RowsAddedTotal-before.RowsAddedTotal != uint64(len(rows)) {
		return fmt.Errorf("VictoriaMetrics accepted %d of %d performance metric rows", after.RowsAddedTotal-before.RowsAddedTotal, len(rows))
	}
	return nil
}

// SavePerformanceSamples writes each sample into its five-minute TSDB bucket
// and the in-memory hot cache. Only the current bucket remains open for writes;
// older buckets are opened briefly when backfilling and closed immediately.
func (s *Store) SavePerformanceSamples(samples []domain.PerformanceSample) error {
	if len(samples) == 0 {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed {
		return errors.New("performance metrics storage is closed")
	}
	if err := s.rotateActiveBucket(time.Now()); err != nil {
		return err
	}
	byBucket := make(map[int64][]domain.PerformanceSample)
	validSamples := make([]domain.PerformanceSample, 0, len(samples))
	for _, sample := range samples {
		if sample.ClusterID <= 0 || sample.NodeID == "" || sample.ObservedAt.IsZero() || !sampleHasMetrics(sample) {
			continue
		}
		bucket := bucketID(sample.ObservedAt)
		byBucket[bucket] = append(byBucket[bucket], sample)
		validSamples = append(validSamples, sample)
	}
	if len(validSamples) == 0 {
		return errors.New("performance sample batch contains no supported metrics")
	}
	buckets := make([]int64, 0, len(byBucket))
	for bucket := range byBucket {
		buckets = append(buckets, bucket)
	}
	sort.Slice(buckets, func(i, j int) bool { return buckets[i] < buckets[j] })
	for _, bucket := range buckets {
		rows := sampleRows(byBucket[bucket])
		st := s.active
		temporary := false
		if bucket != s.activeBucket {
			var err error
			st, err = openVMStorage(s.bucketPath(bucket), s.retention)
			if err != nil {
				return err
			}
			temporary = true
		}
		writeErr := writeRows(st, rows)
		var closeErr error
		if temporary {
			closeErr = closeVMStorage(st)
		}
		if writeErr != nil {
			return writeErr
		}
		if closeErr != nil {
			return closeErr
		}
	}
	if err := s.pruneExpiredBuckets(time.Now()); err != nil {
		return err
	}
	now := time.Now().UTC()
	cutoff := now.Add(-s.hotWindow)
	kept := s.hot[:0]
	for _, item := range s.hot {
		if !item.ObservedAt.Before(cutoff) && !item.ObservedAt.After(now) {
			kept = append(kept, item)
		}
	}
	// Backfilled historical samples belong only in TSDB. Retaining the whole
	// write batch in the hot tier can pin hours of data (and large label maps)
	// in memory even though the hot tier serves only the recent five-minute
	// window.
	for _, item := range validSamples {
		if !item.ObservedAt.Before(cutoff) && !item.ObservedAt.After(now) {
			kept = append(kept, item)
		}
	}
	s.hot = kept
	if len(s.hot) > maxHotSamples {
		s.hot = append([]domain.PerformanceSample(nil), s.hot[len(s.hot)-maxHotSamples:]...)
	}
	return nil
}

type sampleKey struct {
	nodeID string
	at     int64
}

func ensureSample(samples map[sampleKey]*domain.PerformanceSample, clusterID int64, nodeID, nodeName string, at int64) *domain.PerformanceSample {
	key := sampleKey{nodeID: nodeID, at: at}
	item := samples[key]
	if item == nil {
		item = &domain.PerformanceSample{
			ClusterID: clusterID, NodeID: nodeID, NodeName: nodeName,
			ObservedAt: time.UnixMilli(at).UTC(), CPUPercent: -1, HeapUsedPercent: -1,
			HeapUsedBytes: -1, HeapMaxBytes: -1, FSReadOperations: -1, FSReadBytes: -1,
			FSWriteOperations: -1, FSWriteBytes: -1, FSAvailableBytes: -1,
			GCCount: map[string]int64{}, GCTimeMillis: map[string]int64{}, SearchQueryTotal: map[string]int64{}, SearchQueryTimeMillis: map[string]int64{}, IndexingTotal: map[string]int64{}, IndexingTimeMillis: map[string]int64{},
			ThreadPoolQueue: map[string]int64{}, ThreadPoolActive: map[string]int64{}, ThreadPoolRejected: map[string]int64{},
		}
		samples[key] = item
	}
	if item.NodeName == "" {
		item.NodeName = nodeName
	}
	return item
}

func metricValue(item *domain.PerformanceSample, metric, dimension string, value float64) {
	v := int64(math.Round(value))
	switch metric {
	case "esinspector_node_cpu_percent":
		item.CPUPercent = value
	case "esinspector_node_jvm_heap_used_percent":
		item.HeapUsedPercent = value
	case "esinspector_node_jvm_heap_used_bytes":
		item.HeapUsedBytes = v
	case "esinspector_node_jvm_heap_max_bytes":
		item.HeapMaxBytes = v
	case "esinspector_node_jvm_gc_collection_count_total":
		item.GCCount[dimension] = v
	case "esinspector_node_jvm_gc_collection_time_millis_total":
		item.GCTimeMillis[dimension] = v
	case "esinspector_node_search_query_total":
		item.SearchQueryTotal[dimension] = v
	case "esinspector_node_search_query_time_millis_total":
		item.SearchQueryTimeMillis[dimension] = v
	case "esinspector_node_indexing_total":
		item.IndexingTotal[dimension] = v
	case "esinspector_node_indexing_time_millis_total":
		item.IndexingTimeMillis[dimension] = v
	case "esinspector_node_thread_pool_queue":
		item.ThreadPoolQueue[dimension] = v
	case "esinspector_node_thread_pool_active":
		item.ThreadPoolActive[dimension] = v
	case "esinspector_node_thread_pool_rejected_total":
		item.ThreadPoolRejected[dimension] = v
	case "esinspector_node_fs_read_operations_total":
		item.FSIOAvailable = true
		item.FSReadOperations = v
	case "esinspector_node_fs_read_bytes_total":
		item.FSIOAvailable = true
		item.FSReadBytes = v
	case "esinspector_node_fs_write_operations_total":
		item.FSIOAvailable = true
		item.FSWriteOperations = v
	case "esinspector_node_fs_write_bytes_total":
		item.FSIOAvailable = true
		item.FSWriteBytes = v
	case "esinspector_node_fs_available_bytes":
		item.FSAvailable = true
		item.FSAvailableBytes = v
	}
}

func readFromStorage(ctx context.Context, st *vmstorage.Storage, clusterID int64, start, end time.Time) (samples []domain.PerformanceSample, err error) {
	defer func() {
		if recovered := recover(); recovered != nil {
			samples = nil
			err = fmt.Errorf("read embedded performance metrics: %v", recovered)
		}
	}()
	filters := vmstorage.NewTagFilters()
	if err = filters.Add([]byte("cluster_id"), []byte(strconv.FormatInt(clusterID, 10)), false, false); err != nil {
		return nil, fmt.Errorf("build performance query filter: %w", err)
	}
	tr := vmstorage.TimeRange{MinTimestamp: start.UnixMilli(), MaxTimestamp: end.UnixMilli()}
	var search vmstorage.Search
	search.Init(ctx, querytracer.New(false, "Inspect performance query"), st, []*vmstorage.TagFilters{filters}, tr, maxSeries)
	defer search.MustClose()
	items := make(map[sampleKey]*domain.PerformanceSample)
	for search.NextMetricBlock(ctx) {
		var metricName vmstorage.MetricName
		if err = metricName.Unmarshal(search.MetricBlockRef.MetricName); err != nil {
			return nil, fmt.Errorf("decode performance metric labels: %w", err)
		}
		metric := string(metricName.MetricGroup)
		if !strings.HasPrefix(metric, "esinspector_node_") {
			continue
		}
		labels := make(map[string]string, len(metricName.Tags))
		for _, tag := range metricName.Tags {
			labels[string(tag.Key)] = string(tag.Value)
		}
		nodeID := labels["node_id"]
		if nodeID == "" {
			continue
		}
		dimension := labels["pool"]
		if dimension == "" {
			dimension = labels["scope"]
		}
		if dimension == "" {
			dimension = labels["collector"]
		}
		var block vmstorage.Block
		search.MetricBlockRef.BlockRef.MustReadBlock(&block)
		if err = block.UnmarshalData(); err != nil {
			return nil, fmt.Errorf("decode performance metric samples: %w", err)
		}
		timestamps, values := block.AppendRowsWithTimeRangeFilter(nil, nil, tr)
		for i, timestamp := range timestamps {
			item := ensureSample(items, clusterID, nodeID, labels["node_name"], timestamp)
			metricValue(item, metric, dimension, values[i])
		}
	}
	if err = search.Error(); err != nil {
		return nil, fmt.Errorf("query embedded performance metrics: %w", err)
	}
	out := make([]domain.PerformanceSample, 0, len(items))
	for _, item := range items {
		out = append(out, *item)
	}
	return out, nil
}

func (s *Store) readTSDB(ctx context.Context, clusterID int64, since, until time.Time) ([]domain.PerformanceSample, error) {
	now := time.Now()
	retentionStart := now.Add(-s.retention)
	if since.Before(retentionStart) {
		since = retentionStart
	}
	if until.After(now.Add(time.Minute)) {
		until = now.Add(time.Minute)
	}
	if until.Before(since) {
		return []domain.PerformanceSample{}, nil
	}
	firstBucket, lastBucket := bucketID(since), bucketID(until)
	out := make([]domain.PerformanceSample, 0)
	for bucket := firstBucket; bucket <= lastBucket; bucket++ {
		bucketStart := time.Unix(bucket*int64(bucketDuration.Seconds()), 0)
		bucketEnd := bucketStart.Add(bucketDuration)
		start := maxTime(since, bucketStart)
		end := minTime(until, bucketEnd)
		if end.Before(start) {
			continue
		}
		var st *vmstorage.Storage
		temporary := false
		if bucket == s.activeBucket {
			st = s.active
		} else {
			path := s.bucketPath(bucket)
			if _, err := os.Stat(path); errors.Is(err, os.ErrNotExist) {
				continue
			} else if err != nil {
				return nil, fmt.Errorf("stat performance bucket: %w", err)
			}
			var err error
			st, err = openVMStorage(path, s.retention)
			if err != nil {
				return nil, err
			}
			temporary = true
		}
		rows, readErr := readFromStorage(ctx, st, clusterID, start, end)
		var closeErr error
		if temporary {
			closeErr = closeVMStorage(st)
		}
		if readErr != nil {
			return nil, readErr
		}
		if closeErr != nil {
			return nil, closeErr
		}
		out = append(out, rows...)
	}
	return out, nil
}

func maxTime(a, b time.Time) time.Time {
	if a.After(b) {
		return a
	}
	return b
}

func minTime(a, b time.Time) time.Time {
	if a.Before(b) {
		return a
	}
	return b
}

// hotWindowCovers reports whether the in-memory tier contains a continuous
// recent window for every node it has observed. If collection has just started,
// a node has appeared/disappeared, or samples have gaps, the caller falls back
// to the TSDB instead of returning an incomplete memory-only result.
func (s *Store) hotWindowCovers(clusterID int64, cutoff, now time.Time) bool {
	byNode := make(map[string][]time.Time)
	for _, item := range s.hot {
		if item.ClusterID == clusterID && !item.ObservedAt.Before(cutoff) && !item.ObservedAt.After(now) {
			byNode[item.NodeID] = append(byNode[item.NodeID], item.ObservedAt)
		}
	}
	if len(byNode) == 0 {
		return false
	}
	for _, timestamps := range byNode {
		sort.Slice(timestamps, func(i, j int) bool { return timestamps[i].Before(timestamps[j]) })
		if timestamps[0].After(cutoff.Add(20*time.Second)) || timestamps[len(timestamps)-1].Before(now.Add(-20*time.Second)) {
			return false
		}
		for i := 1; i < len(timestamps); i++ {
			if timestamps[i].Sub(timestamps[i-1]) > 30*time.Second {
				return false
			}
		}
	}
	return true
}

// ListPerformanceSamples serves a fully covered five-minute window from memory.
// Longer windows read their older portion from the embedded TSDB and merge the
// in-memory tail. After a restart or a collection gap it falls back to TSDB for
// the full requested interval, preventing holes in the returned trend.
func (s *Store) ListPerformanceSamples(clusterID int64, since time.Time) ([]domain.PerformanceSample, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed {
		return nil, errors.New("performance metrics storage is closed")
	}
	now := time.Now()
	if err := s.rotateActiveBucket(now); err != nil {
		return nil, err
	}
	if err := s.pruneExpiredBuckets(now); err != nil {
		return nil, err
	}
	cutoff := now.Add(-s.hotWindow)
	hotCovered := s.hotWindowCovers(clusterID, cutoff, now)
	queryUntil := now
	if hotCovered {
		queryUntil = cutoff
	}
	var persisted []domain.PerformanceSample
	if since.Before(queryUntil) {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		var err error
		persisted, err = s.readTSDB(ctx, clusterID, since, queryUntil)
		if err != nil {
			return nil, err
		}
	}
	merged := make(map[sampleKey]domain.PerformanceSample, len(persisted)+len(s.hot))
	for _, item := range persisted {
		merged[sampleKey{nodeID: item.NodeID, at: item.ObservedAt.UnixMilli()}] = item
	}
	for _, item := range s.hot {
		if item.ClusterID == clusterID && !item.ObservedAt.Before(since) && !item.ObservedAt.Before(cutoff) && !item.ObservedAt.After(now) {
			merged[sampleKey{nodeID: item.NodeID, at: item.ObservedAt.UnixMilli()}] = item
		}
	}
	out := make([]domain.PerformanceSample, 0, len(merged))
	for _, item := range merged {
		if !item.ObservedAt.Before(since) {
			out = append(out, item)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].NodeID == out[j].NodeID {
			return out[i].ObservedAt.Before(out[j].ObservedAt)
		}
		return out[i].NodeID < out[j].NodeID
	})
	return out, nil
}

var _ interface {
	SavePerformanceSamples([]domain.PerformanceSample) error
	ListPerformanceSamples(int64, time.Time) ([]domain.PerformanceSample, error)
} = (*Store)(nil)
