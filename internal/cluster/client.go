package cluster

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/sdevit/esinspector/internal/domain"
)

type Client struct {
	Base    *url.URL
	HTTP    *http.Client
	Cluster domain.Cluster
}
type Overview struct {
	Name               string  `json:"name"`
	Version            string  `json:"version"`
	Distribution       string  `json:"distribution"`
	Status             string  `json:"status"`
	Nodes              int     `json:"nodes"`
	DataNodes          int     `json:"data_nodes"`
	Indices            int     `json:"indices"`
	Shards             int     `json:"shards"`
	ActiveShards       int     `json:"active_shards"`
	RelocatingShards   int     `json:"relocating_shards"`
	InitializingShards int     `json:"initializing_shards"`
	UnassignedShards   int     `json:"unassigned_shards"`
	HeapPercent        float64 `json:"heap_percent"`
	DiskPercent        float64 `json:"disk_percent"`
	Docs               int64   `json:"docs"`
	StoreBytes         int64   `json:"store_bytes"`
	ThreadPoolQueue    int64   `json:"thread_pool_queue"`
	ThreadPoolActive   int64   `json:"thread_pool_active"`
	ThreadPoolRejected int64   `json:"thread_pool_rejected"`
}
type Index struct {
	Name              string `json:"name"`
	Health            string `json:"health"`
	Status            string `json:"status"`
	Primaries         int    `json:"primaries"`
	Replicas          int    `json:"replicas"`
	Docs              int64  `json:"docs"`
	DeletedDocs       int64  `json:"deleted_docs"`
	StoreBytes        int64  `json:"store_bytes"`
	PrimaryStoreBytes int64  `json:"primary_store_bytes"`
	FieldCount        int    `json:"field_count"`
}
type FieldNode struct {
	Name     string      `json:"name"`
	Path     string      `json:"path"`
	Type     string      `json:"type,omitempty"`
	Children []FieldNode `json:"children,omitempty"`
}
type IndexDetail struct {
	Name       string         `json:"name"`
	FieldCount int            `json:"field_count"`
	FieldTypes map[string]int `json:"field_types"`
	Fields     []FieldNode    `json:"fields"`
	Mapping    map[string]any `json:"mapping"`
	Settings   map[string]any `json:"settings"`
	Aliases    map[string]any `json:"aliases"`
	Stats      map[string]any `json:"stats"`
}
type Shard struct {
	Index            string `json:"index"`
	Shard            string `json:"shard"`
	Primary          string `json:"primary"`
	State            string `json:"state"`
	Docs             string `json:"docs"`
	Store            string `json:"store"`
	IP               string `json:"ip"`
	Node             string `json:"node"`
	UnassignedReason string `json:"unassigned_reason"`
}
type Recovery struct {
	Index           string `json:"index"`
	Shard           string `json:"shard"`
	Stage           string `json:"stage"`
	Type            string `json:"type"`
	SourceNode      string `json:"source_node"`
	TargetNode      string `json:"target_node"`
	FilesPercent    string `json:"files_percent"`
	BytesPercent    string `json:"bytes_percent"`
	TranslogPercent string `json:"translog_percent"`
}
type AllocationExplain struct {
	Index               string           `json:"index"`
	Shard               int              `json:"shard"`
	Primary             bool             `json:"primary"`
	CurrentState        string           `json:"current_state"`
	UnassignedInfo      map[string]any   `json:"unassigned_info"`
	NodeDecisions       []map[string]any `json:"node_allocation_decisions"`
	CanAllocate         string           `json:"can_allocate"`
	AllocateExplanation string           `json:"allocate_explanation"`
}

type Explorer struct {
	Nodes           []Node         `json:"nodes"`
	Shards          []Shard        `json:"shards"`
	Recoveries      []Recovery     `json:"recoveries"`
	ClusterSettings map[string]any `json:"cluster_settings"`
}
type Node struct {
	ID                 string   `json:"id"`
	Name               string   `json:"name"`
	Roles              []string `json:"roles"`
	HeapPercent        float64  `json:"heap_percent"`
	CPUPercent         float64  `json:"cpu_percent"`
	DiskPercent        float64  `json:"disk_percent"`
	ThreadPoolQueue    int64    `json:"thread_pool_queue"`
	ThreadPoolActive   int64    `json:"thread_pool_active"`
	ThreadPoolRejected int64    `json:"thread_pool_rejected"`
}

func New(c domain.Cluster) (*Client, error) {
	u, e := url.Parse(strings.TrimRight(c.Endpoint, "/"))
	if e != nil || u.Scheme == "" || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") {
		return nil, fmt.Errorf("endpoint must be an http or https URL")
	}
	tr := http.DefaultTransport.(*http.Transport).Clone()
	configureProxy(tr)
	if c.InsecureSkipVerify {
		tr.TLSClientConfig = &tls.Config{InsecureSkipVerify: true}
	}
	return &Client{Base: u, HTTP: &http.Client{Transport: tr, Timeout: 15 * time.Second}, Cluster: c}, nil
}
func (c *Client) request(ctx context.Context, path string, out any) error {
	u := *c.Base
	rel, e := url.Parse(path)
	if e != nil {
		return e
	}
	u.Path = strings.TrimRight(c.Base.Path, "/") + rel.Path
	u.RawQuery = rel.RawQuery
	req, e := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if e != nil {
		return e
	}
	switch c.Cluster.AuthType {
	case "basic":
		req.SetBasicAuth(c.Cluster.Username, c.Cluster.Password)
	case "api_key":
		req.Header.Set("Authorization", "ApiKey "+c.Cluster.APIKey)
	}
	resp, e := c.HTTP.Do(req)
	if e != nil {
		return fmt.Errorf("cluster request failed: %w", e)
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 2048))
		return fmt.Errorf("cluster returned %s: %s", resp.Status, strings.TrimSpace(string(b)))
	}
	if out == nil {
		return nil
	}
	if e = json.NewDecoder(io.LimitReader(resp.Body, 16<<20)).Decode(out); e != nil {
		return fmt.Errorf("invalid cluster response: %w", e)
	}
	return nil
}

// AllocationExplain asks the cluster allocation deciders why a shard cannot be assigned.
// The endpoint is read-only and uses the same credentials and response limits as telemetry requests.
func (c *Client) AllocationExplain(ctx context.Context, index string, shard int, primary bool) (AllocationExplain, error) {
	payload, err := json.Marshal(map[string]any{"index": index, "shard": shard, "primary": primary})
	if err != nil {
		return AllocationExplain{}, err
	}
	u := *c.Base
	u.Path = strings.TrimRight(c.Base.Path, "/") + "/_cluster/allocation/explain"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, u.String(), bytes.NewReader(payload))
	if err != nil {
		return AllocationExplain{}, err
	}
	req.Header.Set("Content-Type", "application/json")
	switch c.Cluster.AuthType {
	case "basic":
		req.SetBasicAuth(c.Cluster.Username, c.Cluster.Password)
	case "api_key":
		req.Header.Set("Authorization", "ApiKey "+c.Cluster.APIKey)
	}
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return AllocationExplain{}, fmt.Errorf("allocation explain request failed: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 2048))
		return AllocationExplain{}, fmt.Errorf("allocation explain returned %s: %s", resp.Status, strings.TrimSpace(string(b)))
	}
	var result AllocationExplain
	if err := json.NewDecoder(io.LimitReader(resp.Body, 2<<20)).Decode(&result); err != nil {
		return AllocationExplain{}, fmt.Errorf("invalid allocation explain response: %w", err)
	}
	return result, nil
}

// Execute runs a guided DevTools request against this cluster. The caller is
// responsible for applying the read-only endpoint policy before calling it.
func (c *Client) Execute(ctx context.Context, method, path, body string) (int, string, time.Duration, error) {
	start := time.Now()
	rel, err := url.Parse(path)
	if err != nil || rel.IsAbs() || rel.Host != "" || !strings.HasPrefix(rel.Path, "/") || strings.HasPrefix(rel.Path, "//") {
		return 0, "", time.Since(start), fmt.Errorf("request path must be a cluster-relative API path")
	}
	u := *c.Base
	u.Path = strings.TrimRight(c.Base.Path, "/") + rel.Path
	u.RawQuery = rel.RawQuery
	var payload io.Reader
	if body != "" {
		payload = bytes.NewBufferString(body)
	}
	req, err := http.NewRequestWithContext(ctx, method, u.String(), payload)
	if err != nil {
		return 0, "", time.Since(start), err
	}
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	switch c.Cluster.AuthType {
	case "basic":
		req.SetBasicAuth(c.Cluster.Username, c.Cluster.Password)
	case "api_key":
		req.Header.Set("Authorization", "ApiKey "+c.Cluster.APIKey)
	}
	resp, err := c.HTTP.Do(req)
	elapsed := time.Since(start)
	if err != nil {
		return 0, "", elapsed, fmt.Errorf("cluster request failed: %w", err)
	}
	defer resp.Body.Close()
	data, readErr := io.ReadAll(io.LimitReader(resp.Body, 5<<20))
	if readErr != nil {
		return resp.StatusCode, string(data), time.Since(start), readErr
	}
	if len(data) >= 5<<20 {
		return resp.StatusCode, string(data), time.Since(start), fmt.Errorf("response exceeded 5 MiB limit")
	}
	return resp.StatusCode, string(data), time.Since(start), nil
}

func (c *Client) Test(ctx context.Context) (map[string]any, error) {
	var root map[string]any
	if e := c.request(ctx, "/", &root); e != nil {
		return nil, e
	}
	version, _ := root["version"].(map[string]any)
	v, _ := version["number"].(string)
	dist := "Elasticsearch"
	if b, _ := version["build_flavor"].(string); b == "oss" {
		dist = "Elasticsearch OSS"
	}
	if d, _ := version["distribution"].(string); d != "" {
		dist = strings.ToUpper(d[:1]) + d[1:]
	}
	if tagline, _ := root["tagline"].(string); strings.Contains(strings.ToLower(tagline), "opensearch") {
		dist = "OpenSearch"
	}
	if v == "" {
		v = "unknown"
	}
	name, _ := root["cluster_name"].(string)
	return map[string]any{"version": v, "distribution": dist, "cluster_name": name, "status": "connected"}, nil
}
func (c *Client) Overview(ctx context.Context) (Overview, error) {
	var h map[string]any
	if e := c.request(ctx, "/_cluster/health", &h); e != nil {
		return Overview{}, e
	}
	var stats map[string]any
	if e := c.request(ctx, "/_cluster/stats", &stats); e != nil {
		return Overview{}, e
	}
	var nodes map[string]any
	if e := c.request(ctx, "/_nodes/stats/jvm,fs,process,thread_pool", &nodes); e != nil {
		return Overview{}, e
	}
	var root map[string]any
	if e := c.request(ctx, "/", &root); e != nil {
		return Overview{}, e
	}
	o := Overview{Name: str(root, "cluster_name"), Status: str(h, "status"), Nodes: num(h, "number_of_nodes"), DataNodes: num(h, "number_of_data_nodes"), Shards: num(h, "active_shards") + num(h, "relocating_shards") + num(h, "initializing_shards") + num(h, "unassigned_shards"), ActiveShards: num(h, "active_shards"), RelocatingShards: num(h, "relocating_shards"), InitializingShards: num(h, "initializing_shards"), UnassignedShards: num(h, "unassigned_shards")}
	ver, _ := root["version"].(map[string]any)
	o.Version = str(ver, "number")
	o.Distribution = "Elasticsearch"
	if d := str(ver, "distribution"); d != "" {
		o.Distribution = strings.ToUpper(d[:1]) + d[1:]
	}
	if tag := strings.ToLower(str(root, "tagline")); strings.Contains(tag, "opensearch") {
		o.Distribution = "OpenSearch"
	}
	indices, _ := stats["indices"].(map[string]any)
	o.Indices = num(indices, "count")
	docs, _ := indices["docs"].(map[string]any)
	o.Docs = int64(numf(docs, "count"))
	storeStats, _ := indices["store"].(map[string]any)
	o.StoreBytes = int64(numf(storeStats, "size_in_bytes"))
	heap, fs := 0.0, 0.0
	nodesMap, _ := nodes["nodes"].(map[string]any)
	for _, v := range nodesMap {
		n, _ := v.(map[string]any)
		j, _ := n["jvm"].(map[string]any)
		mem, _ := j["mem"].(map[string]any)
		heap += numf(mem, "heap_used_percent")
		f, _ := n["fs"].(map[string]any)
		totalStats, _ := f["total"].(map[string]any)
		total := numf(totalStats, "total_in_bytes")
		free := numf(totalStats, "available_in_bytes")
		if total > 0 {
			fs += (total - free) / total * 100
		}
		threadPool, _ := n["thread_pool"].(map[string]any)
		for _, poolValue := range threadPool {
			pool, _ := poolValue.(map[string]any)
			o.ThreadPoolQueue += int64(numf(pool, "queue"))
			o.ThreadPoolActive += int64(numf(pool, "active"))
			o.ThreadPoolRejected += int64(numf(pool, "rejected"))
		}
	}
	if len(nodesMap) > 0 {
		o.HeapPercent = heap / float64(len(nodesMap))
		o.DiskPercent = fs / float64(len(nodesMap))
	}
	return o, nil
}
func (c *Client) Indices(ctx context.Context) ([]Index, error) {
	var rows []map[string]any
	if e := c.request(ctx, "/_cat/indices?format=json&bytes=b&expand_wildcards=all", &rows); e != nil {
		return nil, e
	}
	out := make([]Index, 0, len(rows))
	for _, r := range rows {
		out = append(out, Index{Name: str(r, "index"), Health: str(r, "health"), Status: str(r, "status"), Primaries: atoi(r["pri"]), Replicas: atoi(r["rep"]), Docs: atoi64(r["docs.count"]), DeletedDocs: atoi64(r["docs.deleted"]), StoreBytes: atoi64(r["store.size"]), PrimaryStoreBytes: atoi64(r["pri.store.size"])})
	}
	// Fetch mappings once for all indices rather than issuing one request per row.
	// Mapping payloads can be large on real clusters, so preserve the CAT result
	// when this optional enrichment is unavailable or exceeds the response limit.
	var mappings map[string]any
	if c.request(ctx, "/*/_mapping", &mappings) == nil {
		for i := range out {
			if raw, ok := mappings[out[i].Name].(map[string]any); ok {
				definition := mappingDefinition(raw)
				if definition != nil {
					if props, ok := definition["properties"].(map[string]any); ok {
						count := 0
						buildFieldTree(props, "", map[string]int{}, &count)
						out[i].FieldCount = count
					}
					if runtime, ok := definition["runtime"].(map[string]any); ok {
						out[i].FieldCount += len(runtime)
					}
				}
			}
		}
	}
	return out, nil
}
func (c *Client) IndexDetail(ctx context.Context, name string) (IndexDetail, error) {
	if strings.TrimSpace(name) == "" || strings.ContainsAny(name, "/\\?#") {
		return IndexDetail{}, fmt.Errorf("invalid index name")
	}
	escaped := url.PathEscape(name)
	var mappingRoot map[string]any
	if err := c.request(ctx, "/"+escaped+"/_mapping", &mappingRoot); err != nil {
		return IndexDetail{}, err
	}
	var settingsRoot map[string]any
	if err := c.request(ctx, "/"+escaped+"/_settings?flat_settings=true&include_defaults=false", &settingsRoot); err != nil {
		return IndexDetail{}, err
	}
	var aliasesRoot map[string]any
	if err := c.request(ctx, "/"+escaped+"/_alias", &aliasesRoot); err != nil {
		aliasesRoot = map[string]any{}
	}
	var statsRoot map[string]any
	if err := c.request(ctx, "/"+escaped+"/_stats/docs,store,indexing,search,segments,refresh,merge,fielddata,query_cache,request_cache", &statsRoot); err != nil {
		statsRoot = map[string]any{}
	}
	detail := IndexDetail{Name: name, FieldTypes: map[string]int{}, Fields: []FieldNode{}, Mapping: map[string]any{}, Settings: map[string]any{}, Aliases: map[string]any{}, Stats: map[string]any{}}
	if raw, ok := mappingRoot[name].(map[string]any); ok {
		detail.Mapping = raw
		mappings := mappingDefinition(raw)
		if mappings != nil {
			if props, ok := mappings["properties"].(map[string]any); ok {
				detail.Fields = buildFieldTree(props, "", detail.FieldTypes, &detail.FieldCount)
			}
			if runtime, ok := mappings["runtime"].(map[string]any); ok {
				for name, value := range runtime {
					v, _ := value.(map[string]any)
					typ := str(v, "type")
					if typ == "" {
						typ = "runtime"
					}
					detail.FieldTypes[typ]++
					detail.FieldCount++
					detail.Fields = append(detail.Fields, FieldNode{Name: name, Path: name, Type: typ})
				}
			}
		}
	}
	if raw, ok := settingsRoot[name].(map[string]any); ok {
		detail.Settings = raw
	}
	if raw, ok := aliasesRoot[name].(map[string]any); ok {
		detail.Aliases, _ = raw["aliases"].(map[string]any)
	}
	if raw, ok := statsRoot["indices"].(map[string]any); ok {
		if idx, ok := raw[name].(map[string]any); ok {
			detail.Stats = idx
		}
	}
	return detail, nil
}

func mappingDefinition(raw map[string]any) map[string]any {
	mappings, _ := raw["mappings"].(map[string]any)
	if mappings == nil {
		mappings = raw
	}
	if _, ok := mappings["properties"]; ok {
		return mappings
	}
	for _, value := range mappings {
		candidate, ok := value.(map[string]any)
		if !ok {
			continue
		}
		if _, exists := candidate["properties"]; exists {
			return candidate
		}
	}
	return nil
}

func buildFieldTree(properties map[string]any, prefix string, types map[string]int, total *int) []FieldNode {
	keys := make([]string, 0, len(properties))
	for key := range properties {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	out := make([]FieldNode, 0, len(keys))
	for _, name := range keys {
		raw, _ := properties[name].(map[string]any)
		path := name
		if prefix != "" {
			path = prefix + "." + name
		}
		typ := str(raw, "type")
		if typ == "" {
			if _, ok := raw["properties"]; ok {
				typ = "object"
			} else if _, ok := raw["fields"]; ok {
				typ = "multi_field"
			} else {
				typ = "object"
			}
		}
		node := FieldNode{Name: name, Path: path, Type: typ}
		types[typ]++
		*total++
		if child, ok := raw["properties"].(map[string]any); ok {
			node.Children = append(node.Children, buildFieldTree(child, path, types, total)...)
		}
		if child, ok := raw["fields"].(map[string]any); ok {
			node.Children = append(node.Children, buildFieldTree(child, path, types, total)...)
		}
		out = append(out, node)
	}
	return out
}

// Explorer collects the cluster topology and shard placement in a small number
// of requests. Optional recovery/settings endpoints degrade independently.
func (c *Client) Explorer(ctx context.Context) (Explorer, error) {
	result := Explorer{Nodes: []Node{}, Shards: []Shard{}, Recoveries: []Recovery{}, ClusterSettings: map[string]any{}}
	nodes, err := c.Nodes(ctx)
	if err != nil {
		return result, err
	}
	result.Nodes = nodes
	var shards []map[string]any
	if err := c.request(ctx, "/_cat/shards?format=json&bytes=b&h=index,shard,prirep,state,docs,store,ip,node,unassigned.reason", &shards); err != nil {
		return result, err
	}
	for _, row := range shards {
		result.Shards = append(result.Shards, Shard{Index: str(row, "index"), Shard: str(row, "shard"), Primary: str(row, "prirep"), State: str(row, "state"), Docs: str(row, "docs"), Store: str(row, "store"), IP: str(row, "ip"), Node: str(row, "node"), UnassignedReason: str(row, "unassigned.reason")})
	}
	var recoveries []map[string]any
	if err := c.request(ctx, "/_cat/recovery?format=json&active_only=true&h=index,shard,stage,type,source_node,target_node,files_percent,bytes_percent,translog_percent", &recoveries); err == nil {
		for _, row := range recoveries {
			result.Recoveries = append(result.Recoveries, Recovery{Index: str(row, "index"), Shard: str(row, "shard"), Stage: str(row, "stage"), Type: str(row, "type"), SourceNode: str(row, "source_node"), TargetNode: str(row, "target_node"), FilesPercent: str(row, "files_percent"), BytesPercent: str(row, "bytes_percent"), TranslogPercent: str(row, "translog_percent")})
		}
	}
	var settings map[string]any
	if err := c.request(ctx, "/_cluster/settings?include_defaults=true&flat_settings=true", &settings); err == nil {
		result.ClusterSettings = settings
	}
	return result, nil
}

func (c *Client) Nodes(ctx context.Context) ([]Node, error) {
	var raw map[string]any
	if e := c.request(ctx, "/_nodes/stats/jvm,os,fs,thread_pool", &raw); e != nil {
		return nil, e
	}
	nodes, _ := raw["nodes"].(map[string]any)
	out := []Node{}
	for id, v := range nodes {
		n, _ := v.(map[string]any)
		j, _ := n["jvm"].(map[string]any)
		mem, _ := j["mem"].(map[string]any)
		osStats, _ := n["os"].(map[string]any)
		cpu, _ := osStats["cpu"].(map[string]any)
		f, _ := n["fs"].(map[string]any)
		fsTotal, _ := f["total"].(map[string]any)
		total := numf(fsTotal, "total_in_bytes")
		free := numf(fsTotal, "available_in_bytes")
		disk := 0.0
		if total > 0 {
			disk = (total - free) / total * 100
		}
		threadPool, _ := n["thread_pool"].(map[string]any)
		var queue, active, rejected int64
		for _, poolValue := range threadPool {
			pool, _ := poolValue.(map[string]any)
			queue += int64(numf(pool, "queue"))
			active += int64(numf(pool, "active"))
			rejected += int64(numf(pool, "rejected"))
		}
		roles := []string{}
		if rr, ok := n["roles"].([]any); ok {
			for _, x := range rr {
				roles = append(roles, fmt.Sprint(x))
			}
		}
		out = append(out, Node{ID: id, Name: str(n, "name"), Roles: roles, HeapPercent: numf(mem, "heap_used_percent"), CPUPercent: numf(cpu, "percent"), DiskPercent: disk, ThreadPoolQueue: queue, ThreadPoolActive: active, ThreadPoolRejected: rejected})
	}
	return out, nil
}
func str(m map[string]any, k string) string { v, _ := m[k].(string); return v }
func num(m map[string]any, k string) int    { return int(numf(m, k)) }
func numf(m map[string]any, k string) float64 {
	if m == nil {
		return 0
	}
	switch v := m[k].(type) {
	case float64:
		return v
	case json.Number:
		f, _ := v.Float64()
		return f
	}
	return 0
}
func atoi(v any) int { return int(atoi64(v)) }
func atoi64(v any) int64 {
	switch x := v.(type) {
	case string:
		n, _ := strconv.ParseInt(strings.ReplaceAll(x, ",", ""), 10, 64)
		return n
	case float64:
		return int64(x)
	}
	return 0
}

var _ = base64.StdEncoding

// PerformanceSamples collects raw node counters from _nodes/stats. Counter
// identities are preserved; rates are intentionally computed from persisted
// adjacent samples in the application layer, never from a single response.
func (c *Client) PerformanceSamples(ctx context.Context, clusterID int64, observedAt time.Time) ([]domain.PerformanceSample, error) {
	var raw map[string]any
	if err := c.request(ctx, "/_nodes/stats/os,jvm,thread_pool,fs,indices", &raw); err != nil {
		return nil, err
	}
	nodes, _ := raw["nodes"].(map[string]any)
	out := make([]domain.PerformanceSample, 0, len(nodes))
	for id, value := range nodes {
		node, _ := value.(map[string]any)
		osStats, _ := node["os"].(map[string]any)
		cpu, _ := osStats["cpu"].(map[string]any)
		jvm, _ := node["jvm"].(map[string]any)
		mem, _ := jvm["mem"].(map[string]any)
		gc, _ := jvm["gc"].(map[string]any)
		collectors, _ := gc["collectors"].(map[string]any)
		gcCount, gcTime := map[string]int64{}, map[string]int64{}
		searchTotal, searchTime, indexingTotal, indexingTime := map[string]int64{}, map[string]int64{}, map[string]int64{}, map[string]int64{}
		indices, _ := node["indices"].(map[string]any)
		search, _ := indices["search"].(map[string]any)
		indexing, _ := indices["indexing"].(map[string]any)
		for name, source := range map[string]map[string]any{"all": search} {
			if v, ok := source["query_total"]; ok && v != nil {
				searchTotal[name] = int64(numf(source, "query_total"))
			}
			if v, ok := source["query_time_in_millis"]; ok && v != nil {
				searchTime[name] = int64(numf(source, "query_time_in_millis"))
			}
		}
		for name, source := range map[string]map[string]any{"all": indexing} {
			if v, ok := source["index_total"]; ok && v != nil {
				indexingTotal[name] = int64(numf(source, "index_total"))
			}
			if v, ok := source["index_time_in_millis"]; ok && v != nil {
				indexingTime[name] = int64(numf(source, "index_time_in_millis"))
			}
		}
		for name, item := range collectors {
			stats, _ := item.(map[string]any)
			if value, ok := stats["collection_count"]; ok && value != nil {
				if count := int64(numf(stats, "collection_count")); count >= 0 {
					gcCount[name] = count
				}
			}
			if value, ok := stats["collection_time_in_millis"]; ok && value != nil {
				if elapsed := int64(numf(stats, "collection_time_in_millis")); elapsed >= 0 {
					gcTime[name] = elapsed
				}
			}
		}
		pools, _ := node["thread_pool"].(map[string]any)
		queue, active, rejected := map[string]int64{}, map[string]int64{}, map[string]int64{}
		for name, item := range pools {
			stats, _ := item.(map[string]any)
			if value, ok := stats["queue"]; ok && value != nil {
				if count := int64(numf(stats, "queue")); count >= 0 {
					queue[name] = count
				}
			}
			if value, ok := stats["active"]; ok && value != nil {
				if count := int64(numf(stats, "active")); count >= 0 {
					active[name] = count
				}
			}
			if value, ok := stats["rejected"]; ok && value != nil {
				if count := int64(numf(stats, "rejected")); count >= 0 {
					rejected[name] = count
				}
			}
		}
		fs, _ := node["fs"].(map[string]any)
		total, _ := fs["total"].(map[string]any)
		ioStats, _ := fs["io_stats"].(map[string]any)
		ioTotal, _ := ioStats["total"].(map[string]any)
		cpuPercent := -1.0
		if value, ok := cpu["percent"]; ok && value != nil {
			if percent := numf(cpu, "percent"); percent >= 0 {
				cpuPercent = percent
			}
		}
		heapPercent := -1.0
		if value, ok := mem["heap_used_percent"]; ok && value != nil {
			if percent := numf(mem, "heap_used_percent"); percent >= 0 {
				heapPercent = percent
			}
		}
		heapUsedBytes, heapMaxBytes := int64(-1), int64(-1)
		if value, ok := mem["heap_used_in_bytes"]; ok && value != nil {
			if bytes := int64(numf(mem, "heap_used_in_bytes")); bytes >= 0 {
				heapUsedBytes = bytes
			}
		}
		if value, ok := mem["heap_max_in_bytes"]; ok && value != nil {
			if bytes := int64(numf(mem, "heap_max_in_bytes")); bytes >= 0 {
				heapMaxBytes = bytes
			}
		}
		fsReadOps, fsWriteOps := int64(-1), int64(-1)
		fsReadBytes, fsWriteBytes, fsAvailableBytes := int64(-1), int64(-1), int64(-1)
		if value, ok := ioTotal["read_operations"]; ok && value != nil {
			if count := int64(numf(ioTotal, "read_operations")); count >= 0 {
				fsReadOps = count
			}
		}
		if value, ok := ioTotal["write_operations"]; ok && value != nil {
			if count := int64(numf(ioTotal, "write_operations")); count >= 0 {
				fsWriteOps = count
			}
		}
		if value, ok := ioTotal["read_kilobytes"]; ok && value != nil {
			if bytes := int64(numf(ioTotal, "read_kilobytes")); bytes >= 0 {
				fsReadBytes = bytes * 1024
			}
		}
		if value, ok := ioTotal["write_kilobytes"]; ok && value != nil {
			if bytes := int64(numf(ioTotal, "write_kilobytes")); bytes >= 0 {
				fsWriteBytes = bytes * 1024
			}
		}
		if value, ok := total["available_in_bytes"]; ok && value != nil {
			if bytes := int64(numf(total, "available_in_bytes")); bytes >= 0 {
				fsAvailableBytes = bytes
			}
		}
		fsAvailable := fsAvailableBytes >= 0
		fsIOAvailable := fsReadOps >= 0 || fsWriteOps >= 0 || fsReadBytes >= 0 || fsWriteBytes >= 0
		out = append(out, domain.PerformanceSample{
			ClusterID: clusterID, NodeID: id, NodeName: str(node, "name"), ObservedAt: observedAt,
			CPUPercent: cpuPercent, HeapUsedPercent: heapPercent, HeapUsedBytes: heapUsedBytes, HeapMaxBytes: heapMaxBytes,
			GCCount: gcCount, GCTimeMillis: gcTime, SearchQueryTotal: searchTotal, SearchQueryTimeMillis: searchTime, IndexingTotal: indexingTotal, IndexingTimeMillis: indexingTime,
			ThreadPoolQueue: queue, ThreadPoolActive: active, ThreadPoolRejected: rejected,
			FSReadOperations: fsReadOps, FSReadBytes: fsReadBytes, FSWriteOperations: fsWriteOps, FSWriteBytes: fsWriteBytes,
			FSAvailableBytes: fsAvailableBytes, FSIOAvailable: fsIOAvailable, FSAvailable: fsAvailable,
		})
	}
	return out, nil
}
