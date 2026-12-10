package cluster

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/sdevit/esinspector/internal/store"
)

func TestOverviewAndNodes(t *testing.T) {
	mux := http.NewServeMux()
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"cluster_name": "test", "version": map[string]any{"number": "8.15.0"}, "tagline": "You Know, for Search"})
	})
	mux.HandleFunc("/_cluster/health", func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"status": "yellow", "number_of_nodes": 2, "number_of_data_nodes": 2, "active_shards": 12, "relocating_shards": 1, "initializing_shards": 0, "unassigned_shards": 2})
	})
	mux.HandleFunc("/_cluster/stats", func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"indices": map[string]any{"count": 3, "docs": map[string]any{"count": 1000}, "store": map[string]any{"size_in_bytes": 4096}}})
	})
	nodeStats := map[string]any{"nodes": map[string]any{"n1": map[string]any{"name": "node-1", "roles": []any{"data_hot", "master"}, "jvm": map[string]any{"mem": map[string]any{"heap_used_percent": 85}}, "os": map[string]any{"cpu": map[string]any{"percent": 23}}, "fs": map[string]any{"total": map[string]any{"total_in_bytes": 1000, "available_in_bytes": 250}}}, "n2": map[string]any{"name": "node-2", "roles": []any{"data_content"}, "jvm": map[string]any{"mem": map[string]any{"heap_used_percent": 65}}, "os": map[string]any{"cpu": map[string]any{"percent": 10}}, "fs": map[string]any{"total": map[string]any{"total_in_bytes": 2000, "available_in_bytes": 1000}}}}}
	mux.HandleFunc("/_nodes/stats/jvm,fs,process", func(w http.ResponseWriter, r *http.Request) { _ = json.NewEncoder(w).Encode(nodeStats) })
	mux.HandleFunc("/_nodes/stats/jvm,os,fs", func(w http.ResponseWriter, r *http.Request) { _ = json.NewEncoder(w).Encode(nodeStats) })
	srv := httptest.NewServer(mux)
	defer srv.Close()
	c, err := New(store.Cluster{Endpoint: srv.URL})
	if err != nil {
		t.Fatal(err)
	}
	o, err := c.Overview(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if o.Name != "test" || o.Nodes != 2 || o.Indices != 3 || o.Docs != 1000 || o.Shards != 15 {
		t.Fatalf("unexpected overview: %+v", o)
	}
	if o.HeapPercent != 75 || o.DiskPercent != 62.5 {
		t.Fatalf("unexpected resource averages: heap=%v disk=%v", o.HeapPercent, o.DiskPercent)
	}
	nodes, err := c.Nodes(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(nodes) != 2 {
		t.Fatalf("want 2 nodes, got %d", len(nodes))
	}
	for _, n := range nodes {
		if n.DiskPercent == 0 {
			t.Fatalf("disk metric missing for node %+v", n)
		}
	}
}

func TestNewRejectsInvalidEndpoint(t *testing.T) {
	for _, endpoint := range []string{"", "localhost:9200", "ftp://localhost"} {
		if _, err := New(store.Cluster{Endpoint: endpoint}); err == nil {
			t.Errorf("expected error for %q", endpoint)
		}
	}
}

func TestIndicesPreservesQueryParameters(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/_cat/indices" {
			t.Errorf("unexpected path %q", r.URL.Path)
		}
		if r.URL.Query().Get("format") != "json" || r.URL.Query().Get("bytes") != "b" {
			t.Errorf("query parameters missing: %s", r.URL.RawQuery)
		}
		_ = json.NewEncoder(w).Encode([]map[string]any{{"index": "logs", "health": "green", "status": "open", "pri": "3", "rep": "1", "docs.count": "120", "docs.deleted": "5", "store.size": "4096", "pri.store.size": "2048"}})
	}))
	defer srv.Close()
	c, err := New(store.Cluster{Endpoint: srv.URL})
	if err != nil {
		t.Fatal(err)
	}
	rows, err := c.Indices(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 1 || rows[0].Name != "logs" || rows[0].Primaries != 3 || rows[0].Docs != 120 || rows[0].StoreBytes != 4096 {
		t.Fatalf("unexpected index rows: %+v", rows)
	}
}
