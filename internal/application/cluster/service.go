// Package cluster implements cluster management and cluster data use cases.
package cluster

import (
	"context"
	"errors"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/sdevit/esinspector/internal/domain"
	clusterclient "github.com/sdevit/esinspector/internal/engines/compat"
	"github.com/sdevit/esinspector/internal/repository"
)

type explorerCacheEntry struct {
	value     clusterclient.Explorer
	expiresAt time.Time
}

type Service struct {
	clusters      repository.ClusterRepository
	explorerMu    sync.Mutex
	explorerCache map[int64]explorerCacheEntry
	explorerLocks map[int64]*sync.Mutex
}

const explorerSnapshotTTL = 15 * time.Second

func New(clusters repository.ClusterRepository) *Service {
	return &Service{clusters: clusters, explorerCache: make(map[int64]explorerCacheEntry), explorerLocks: make(map[int64]*sync.Mutex)}
}
func (s *Service) List() ([]domain.Cluster, error)      { return s.clusters.ListClusters() }
func (s *Service) Get(id int64) (domain.Cluster, error) { return s.clusters.GetCluster(id) }
func (s *Service) Delete(id int64) error {
	if err := s.clusters.DeleteCluster(id); err != nil {
		return err
	}
	s.explorerMu.Lock()
	delete(s.explorerCache, id)
	s.explorerMu.Unlock()
	return nil
}
func (s *Service) Test(c domain.Cluster) (map[string]any, error) {
	cl, err := clusterclient.New(c)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	return cl.Test(ctx)
}
func (s *Service) Create(c domain.Cluster) (domain.Cluster, error) {
	if strings.TrimSpace(c.Name) == "" {
		return c, errors.New("name is required")
	}
	if _, err := clusterclient.New(c); err != nil {
		return c, err
	}
	meta, err := s.Test(c)
	if err != nil {
		return c, err
	}
	c.Version, _ = meta["version"].(string)
	c.Distribution, _ = meta["distribution"].(string)
	c.Engine, _ = meta["engine"].(string)
	return s.clusters.SaveCluster(c)
}
func (s *Service) Client(id int64) (*clusterclient.Client, error) {
	c, err := s.clusters.GetCluster(id)
	if err != nil {
		return nil, err
	}
	return clusterclient.New(c)
}
func (s *Service) Overview(ctx context.Context, id int64) (clusterclient.Overview, error) {
	cl, err := s.Client(id)
	if err != nil {
		return clusterclient.Overview{}, err
	}
	return cl.Overview(ctx)
}
func (s *Service) Indices(ctx context.Context, id int64) ([]clusterclient.Index, error) {
	cl, err := s.Client(id)
	if err != nil {
		return nil, err
	}
	return cl.Indices(ctx)
}
func (s *Service) IndexDetail(ctx context.Context, id int64, name string) (clusterclient.IndexDetail, error) {
	cl, err := s.Client(id)
	if err != nil {
		return clusterclient.IndexDetail{}, err
	}
	return cl.IndexDetail(ctx, name)
}

type NodeShardCount struct {
	Node  string `json:"node"`
	Count int    `json:"count"`
}

type ExplorerSummary struct {
	Nodes              []clusterclient.Node     `json:"nodes"`
	Recoveries         []clusterclient.Recovery `json:"recoveries"`
	ClusterSettings    map[string]any           `json:"cluster_settings"`
	ShardCount         int                      `json:"shard_count"`
	UnassignedShards   int                      `json:"unassigned_shards"`
	RelocatingShards   int                      `json:"relocating_shards"`
	InitializingShards int                      `json:"initializing_shards"`
	ShardDistribution  []NodeShardCount         `json:"shard_distribution"`
}

type ExplorerShardQuery struct {
	Page     int
	PageSize int
	State    string
	Query    string
	Sort     string
	Order    string
}

type ExplorerShardPage struct {
	Items    []clusterclient.Shard `json:"items"`
	Total    int                   `json:"total"`
	Page     int                   `json:"page"`
	PageSize int                   `json:"page_size"`
}

func (s *Service) explorerSnapshot(ctx context.Context, id int64, refresh bool) (clusterclient.Explorer, error) {
	now := time.Now()
	s.explorerMu.Lock()
	if !refresh {
		if entry, ok := s.explorerCache[id]; ok && now.Before(entry.expiresAt) {
			s.explorerMu.Unlock()
			return entry.value, nil
		}
	}
	lock := s.explorerLocks[id]
	if lock == nil {
		lock = &sync.Mutex{}
		s.explorerLocks[id] = lock
	}
	s.explorerMu.Unlock()

	lock.Lock()
	defer lock.Unlock()
	if !refresh {
		s.explorerMu.Lock()
		entry, ok := s.explorerCache[id]
		s.explorerMu.Unlock()
		if ok && time.Now().Before(entry.expiresAt) {
			return entry.value, nil
		}
	}
	client, err := s.Client(id)
	if err != nil {
		return clusterclient.Explorer{}, err
	}
	value, err := client.Explorer(ctx)
	if err != nil {
		return clusterclient.Explorer{}, err
	}
	s.explorerMu.Lock()
	s.explorerCache[id] = explorerCacheEntry{value: value, expiresAt: time.Now().Add(explorerSnapshotTTL)}
	s.explorerMu.Unlock()
	return value, nil
}

func (s *Service) Explorer(ctx context.Context, id int64) (clusterclient.Explorer, error) {
	return s.explorerSnapshot(ctx, id, false)
}

func (s *Service) ExplorerSummary(ctx context.Context, id int64, refresh bool) (ExplorerSummary, error) {
	snapshot, err := s.explorerSnapshot(ctx, id, refresh)
	if err != nil {
		return ExplorerSummary{}, err
	}
	distribution := make(map[string]int)
	var unassigned, relocating, initializing int
	for _, shard := range snapshot.Shards {
		switch strings.ToUpper(shard.State) {
		case "UNASSIGNED":
			unassigned++
		case "RELOCATING":
			relocating++
		case "INITIALIZING":
			initializing++
		}
		if shard.Node != "" {
			distribution[shard.Node]++
		}
	}
	counts := make([]NodeShardCount, 0, len(distribution))
	for node, count := range distribution {
		counts = append(counts, NodeShardCount{Node: node, Count: count})
	}
	sort.Slice(counts, func(i, j int) bool {
		if counts[i].Count == counts[j].Count {
			return counts[i].Node < counts[j].Node
		}
		return counts[i].Count > counts[j].Count
	})
	return ExplorerSummary{Nodes: snapshot.Nodes, Recoveries: snapshot.Recoveries, ClusterSettings: snapshot.ClusterSettings, ShardCount: len(snapshot.Shards), UnassignedShards: unassigned, RelocatingShards: relocating, InitializingShards: initializing, ShardDistribution: counts}, nil
}

func (s *Service) ExplorerShards(ctx context.Context, id int64, query ExplorerShardQuery) (ExplorerShardPage, error) {
	snapshot, err := s.explorerSnapshot(ctx, id, false)
	if err != nil {
		return ExplorerShardPage{}, err
	}
	return paginateExplorerShards(snapshot.Shards, query), nil
}

func paginateExplorerShards(shards []clusterclient.Shard, query ExplorerShardQuery) ExplorerShardPage {
	page := query.Page
	if page < 1 {
		page = 1
	}
	pageSize := query.PageSize
	if pageSize < 1 {
		pageSize = 50
	}
	if pageSize > 200 {
		pageSize = 200
	}
	state := strings.ToUpper(strings.TrimSpace(query.State))
	needle := strings.ToLower(strings.TrimSpace(query.Query))
	filtered := make([]clusterclient.Shard, 0, len(shards))
	for _, shard := range shards {
		if state != "" && state != "ALL" && strings.ToUpper(shard.State) != state {
			continue
		}
		if needle != "" {
			text := strings.ToLower(strings.Join([]string{shard.Index, shard.Node, shard.State, shard.UnassignedReason, shard.IP, shard.Primary}, " "))
			if !strings.Contains(text, needle) {
				continue
			}
		}
		filtered = append(filtered, shard)
	}
	sortKey := strings.ToLower(strings.TrimSpace(query.Sort))
	allowed := map[string]bool{"index": true, "shard": true, "primary": true, "state": true, "node": true, "ip": true, "docs": true, "store": true, "unassigned_reason": true}
	if !allowed[sortKey] {
		sortKey = "index"
	}
	descending := strings.EqualFold(query.Order, "desc")
	value := func(shard clusterclient.Shard) string {
		switch sortKey {
		case "shard":
			return shard.Shard
		case "primary":
			return shard.Primary
		case "state":
			return shard.State
		case "node":
			return shard.Node
		case "ip":
			return shard.IP
		case "docs":
			return shard.Docs
		case "store":
			return shard.Store
		case "unassigned_reason":
			return shard.UnassignedReason
		default:
			return shard.Index
		}
	}
	sort.SliceStable(filtered, func(i, j int) bool {
		a, b := value(filtered[i]), value(filtered[j])
		if sortKey == "docs" || sortKey == "store" || sortKey == "shard" {
			av, aerr := strconv.ParseFloat(strings.TrimSpace(a), 64)
			bv, berr := strconv.ParseFloat(strings.TrimSpace(b), 64)
			if aerr == nil && berr == nil {
				if descending {
					return av > bv
				}
				return av < bv
			}
		}
		if descending {
			return strings.ToLower(a) > strings.ToLower(b)
		}
		return strings.ToLower(a) < strings.ToLower(b)
	})
	total := len(filtered)
	start := total
	if page-1 <= total/pageSize {
		start = (page - 1) * pageSize
	}
	end := start + pageSize
	if end > total {
		end = total
	}
	items := append([]clusterclient.Shard(nil), filtered[start:end]...)
	return ExplorerShardPage{Items: items, Total: total, Page: page, PageSize: pageSize}
}
func (s *Service) Nodes(ctx context.Context, id int64) ([]clusterclient.Node, error) {
	cl, err := s.Client(id)
	if err != nil {
		return nil, err
	}
	return cl.Nodes(ctx)
}
