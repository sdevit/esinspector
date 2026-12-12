package cluster

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"github.com/sdevit/esinspector/internal/domain"
	_ "github.com/sdevit/esinspector/internal/engines/compat"
	clusterclient "github.com/sdevit/esinspector/internal/engines/compat"
	_ "github.com/sdevit/esinspector/internal/engines/easysearch"
	_ "github.com/sdevit/esinspector/internal/engines/elasticsearch"
	_ "github.com/sdevit/esinspector/internal/engines/opensearch"
)

type explorerTestRepository struct{ cluster domain.Cluster }

func (r explorerTestRepository) ListClusters() ([]domain.Cluster, error) {
	return []domain.Cluster{r.cluster}, nil
}
func (r explorerTestRepository) GetCluster(id int64) (domain.Cluster, error) { return r.cluster, nil }
func (r explorerTestRepository) SaveCluster(value domain.Cluster) (domain.Cluster, error) {
	return value, nil
}
func (r explorerTestRepository) DeleteCluster(int64) error { return nil }

func TestExplorerSnapshotCachesAndPaginatesShardData(t *testing.T) {
	var shardRequests atomic.Int32
	shards := []map[string]string{
		{"index": "logs-a", "shard": "0", "prirep": "p", "state": "STARTED", "docs": "100", "store": "1000", "node": "node-a"},
		{"index": "logs-a", "shard": "1", "prirep": "r", "state": "STARTED", "docs": "300", "store": "3000", "node": "node-b"},
		{"index": "logs-b", "shard": "0", "prirep": "p", "state": "UNASSIGNED", "docs": "0", "store": "0", "node": ""},
		{"index": "metrics", "shard": "0", "prirep": "p", "state": "RELOCATING", "docs": "200", "store": "2000", "node": "node-a"},
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/_nodes/stats/jvm,os,fs,thread_pool":
			_, _ = w.Write([]byte(`{"nodes":{}}`))
		case "/_cat/shards":
			shardRequests.Add(1)
			_ = json.NewEncoder(w).Encode(shards)
		case "/_cat/recovery":
			_, _ = w.Write([]byte(`[]`))
		case "/_cluster/settings":
			_, _ = w.Write([]byte(`{}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	service := New(explorerTestRepository{cluster: domain.Cluster{ID: 7, Name: "test", Endpoint: server.URL}})
	summary, err := service.ExplorerSummary(context.Background(), 7, false)
	if err != nil {
		t.Fatalf("load explorer summary: %v", err)
	}
	if summary.ShardCount != 4 || summary.UnassignedShards != 1 || summary.RelocatingShards != 1 {
		t.Fatalf("unexpected summary counts: %+v", summary)
	}
	if len(summary.ShardDistribution) != 2 || summary.ShardDistribution[0].Node != "node-a" || summary.ShardDistribution[0].Count != 2 {
		t.Fatalf("unexpected node distribution: %+v", summary.ShardDistribution)
	}

	first, err := service.ExplorerShards(context.Background(), 7, ExplorerShardQuery{Page: 1, PageSize: 1, State: "STARTED", Query: "logs-", Sort: "docs", Order: "desc"})
	if err != nil {
		t.Fatalf("load first shard page: %v", err)
	}
	if first.Total != 2 || len(first.Items) != 1 || first.Items[0].Docs != "300" || first.Page != 1 || first.PageSize != 1 {
		t.Fatalf("unexpected first page: %+v", first)
	}
	second, err := service.ExplorerShards(context.Background(), 7, ExplorerShardQuery{Page: 2, PageSize: 1, State: "STARTED", Query: "logs-", Sort: "docs", Order: "desc"})
	if err != nil {
		t.Fatalf("load second shard page: %v", err)
	}
	if second.Total != 2 || len(second.Items) != 1 || second.Items[0].Docs != "100" {
		t.Fatalf("unexpected second page: %+v", second)
	}
	if got := shardRequests.Load(); got != 1 {
		t.Fatalf("expected page requests to share one cluster snapshot, got %d _cat/shards calls", got)
	}

	if _, err := service.ExplorerSummary(context.Background(), 7, true); err != nil {
		t.Fatalf("force refresh explorer snapshot: %v", err)
	}
	if got := shardRequests.Load(); got != 2 {
		t.Fatalf("expected explicit refresh to collect a new snapshot, got %d _cat/shards calls", got)
	}
}

func TestPaginateExplorerShardsClampsPageSizeAndSortsSafely(t *testing.T) {
	shards := []clusterclient.Shard{{Index: "z", Docs: "20"}, {Index: "a", Docs: "100"}, {Index: "m", Docs: "50"}}
	page := paginateExplorerShards(shards, ExplorerShardQuery{Page: 0, PageSize: 999, Sort: "index", Order: "asc"})
	if page.Page != 1 || page.PageSize != 200 || page.Total != 3 || len(page.Items) != 3 {
		t.Fatalf("pagination bounds not applied: %+v", page)
	}
	if page.Items[0].Index != "a" || page.Items[1].Index != "m" || page.Items[2].Index != "z" {
		t.Fatalf("unexpected stable sort order: %+v", page.Items)
	}
	last := paginateExplorerShards(shards, ExplorerShardQuery{Page: int(^uint(0) >> 1), PageSize: 200})
	if len(last.Items) != 0 || last.Total != 3 {
		t.Fatalf("out-of-range page should be empty without overflowing: %+v", last)
	}
}

func TestNormalizeExplorerShardSortUsesAllowlist(t *testing.T) {
	for _, field := range []string{"index", "shard", "primary", "state", "node", "ip", "docs", "store", "unassigned_reason"} {
		if got := normalizeExplorerShardSort(field); got != field {
			t.Fatalf("allowed field %q normalized to %q", field, got)
		}
	}
	for _, field := range []string{"", "unknown", "index desc; drop table", "_script"} {
		if got := normalizeExplorerShardSort(field); got != "index" {
			t.Fatalf("unsafe field %q was not rejected: %q", field, got)
		}
	}
}
