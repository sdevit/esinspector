package inspection

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/sdevit/esinspector/internal/domain"
	"github.com/sdevit/esinspector/internal/infrastructure/persistence/sqlite"
)

func TestRunDiagnosticsCombinesLiveSignalsAndInspectionHistory(t *testing.T) {
	mux := http.NewServeMux()
	mux.HandleFunc("/", func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"cluster_name": "test", "version": map[string]any{"number": "8.15.0"}})
	})
	mux.HandleFunc("/_cluster/health", func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"status": "red", "number_of_nodes": 1, "number_of_data_nodes": 1, "active_shards": 2, "unassigned_shards": 1})
	})
	mux.HandleFunc("/_cluster/stats", func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"indices": map[string]any{"count": 1, "docs": map[string]any{"count": 10}, "store": map[string]any{"size_in_bytes": 1024}}})
	})
	nodeStats := map[string]any{"nodes": map[string]any{"node-1": map[string]any{"name": "node-1", "roles": []string{"data"}, "jvm": map[string]any{"mem": map[string]any{"heap_used_percent": 95}}, "os": map[string]any{"cpu": map[string]any{"percent": 50}}, "fs": map[string]any{"total": map[string]any{"total_in_bytes": 1000, "available_in_bytes": 100}}, "thread_pool": map[string]any{"write": map[string]any{"queue": 3, "active": 2, "rejected": 8}}}}}
	mux.HandleFunc("/_nodes/stats/jvm,fs,process,thread_pool", func(w http.ResponseWriter, _ *http.Request) { _ = json.NewEncoder(w).Encode(nodeStats) })
	mux.HandleFunc("/_nodes/stats/jvm,os,fs,thread_pool", func(w http.ResponseWriter, _ *http.Request) { _ = json.NewEncoder(w).Encode(nodeStats) })
	mux.HandleFunc("/_cat/indices", func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "indices privilege missing", http.StatusForbidden)
	})
	mux.HandleFunc("/*/_mapping", func(w http.ResponseWriter, _ *http.Request) { _ = json.NewEncoder(w).Encode(map[string]any{}) })
	mux.HandleFunc("/_cat/shards", func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode([]map[string]any{{"index": "events", "shard": "0", "prirep": "p", "state": "UNASSIGNED", "unassigned.reason": "NODE_LEFT"}})
	})
	mux.HandleFunc("/_cluster/allocation/explain", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			t.Errorf("allocation explain must use POST, got %s", r.Method)
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"index": "events", "shard": 0, "primary": true, "current_state": "unassigned", "can_allocate": "no", "node_allocation_decisions": []any{map[string]any{"node_name": "node-1", "deciders": []any{map[string]any{"decider": "disk_threshold", "decision": "NO", "explanation": "disk usage exceeds watermark"}}}}})
	})
	mux.HandleFunc("/_cat/recovery", func(w http.ResponseWriter, _ *http.Request) { _ = json.NewEncoder(w).Encode([]map[string]any{}) })
	mux.HandleFunc("/_cluster/settings", func(w http.ResponseWriter, _ *http.Request) { _ = json.NewEncoder(w).Encode(map[string]any{}) })
	upstream := httptest.NewServer(mux)
	defer upstream.Close()

	store, err := sqlite.Open(filepath.Join(t.TempDir(), "diagnostics.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	c, err := store.SaveCluster(domain.Cluster{Name: "test", Endpoint: upstream.URL, AuthType: "none"})
	if err != nil {
		t.Fatal(err)
	}
	_, err = store.SaveInspection(domain.Inspection{ClusterID: c.ID, Status: "completed", FindingCount: 1, Findings: json.RawMessage(`[{"code":"CLUSTER_RED","severity":"critical"}]`)})
	if err != nil {
		t.Fatal(err)
	}

	report, err := New(store, store, store).RunDiagnostics(context.Background(), c.ID)
	if err != nil {
		t.Fatal(err)
	}
	if report.ClusterID != c.ID || report.Summary.Critical < 2 || report.Summary.Warning < 1 {
		t.Fatalf("unexpected diagnostic report: %+v", report)
	}
	if len(report.CollectionIssues) != 1 || report.CollectionIssues[0].Source != "_cat/indices" {
		t.Fatalf("expected partial collection warning without failing diagnostics: %+v", report.CollectionIssues)
	}
	codes := map[string]bool{}
	for _, f := range report.Findings {
		codes[f.Code] = true
	}
	for _, code := range []string{"CLUSTER_HEALTH_RED", "SHARDS_UNASSIGNED", "JVM_HEAP_PRESSURE", "THREAD_POOL_REJECTIONS", "INSPECTION_HISTORY_CONTEXT"} {
		if !codes[code] {
			t.Errorf("missing diagnostic %s", code)
		}
	}
	for _, finding := range report.Findings {
		if finding.Code == "SHARDS_UNASSIGNED" {
			if !strings.Contains(finding.RootCause, "disk_threshold") {
				t.Fatalf("allocation decider was not correlated: %s", finding.RootCause)
			}
			for _, item := range finding.Evidence {
				if item.Source == "_cluster/allocation/explain" {
					return
				}
			}
			t.Fatal("allocation explain evidence missing from finding")
		}
	}
	t.Fatal("unassigned shard finding missing")
}
