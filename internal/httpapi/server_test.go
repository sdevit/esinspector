package httpapi

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/sdevit/esinspector/internal/domain"
	"github.com/sdevit/esinspector/internal/infrastructure/persistence/sqlite"
)

func TestHealthAndClusterList(t *testing.T) {
	st, err := sqlite.Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	srv := New(st, st, st)
	for _, path := range []string{"/api/health", "/api/clusters"} {
		r := httptest.NewRequest("GET", path, nil)
		w := httptest.NewRecorder()
		srv.Handler().ServeHTTP(w, r)
		if w.Code != 200 {
			t.Fatalf("%s: status %d body %s", path, w.Code, w.Body.String())
		}
	}
}

func TestDiagnosticsRoute(t *testing.T) {
	upstreamMux := http.NewServeMux()
	upstreamMux.HandleFunc("/", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"cluster_name":"test","version":{"number":"8.15.0"}}`))
	})
	upstreamMux.HandleFunc("/_cluster/health", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"status":"green","number_of_nodes":1,"number_of_data_nodes":1,"active_shards":1,"unassigned_shards":0}`))
	})
	upstreamMux.HandleFunc("/_cluster/stats", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"indices":{"count":0,"docs":{"count":0},"store":{"size_in_bytes":0}}}`))
	})
	nodeStats := `{"nodes":{"node-1":{"name":"node-1","roles":["data"],"jvm":{"mem":{"heap_used_percent":30}},"os":{"cpu":{"percent":5}},"fs":{"total":{"total_in_bytes":1000,"available_in_bytes":800}},"thread_pool":{"write":{"queue":0,"active":1,"rejected":0}}}}}`
	upstreamMux.HandleFunc("/_nodes/stats/jvm,fs,process,thread_pool", func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(nodeStats)) })
	upstreamMux.HandleFunc("/_nodes/stats/jvm,os,fs,thread_pool", func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(nodeStats)) })
	upstreamMux.HandleFunc("/_cat/indices", func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(`[]`)) })
	upstreamMux.HandleFunc("/*/_mapping", func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(`{}`)) })
	upstreamMux.HandleFunc("/_cat/shards", func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(`[]`)) })
	upstreamMux.HandleFunc("/_cat/recovery", func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(`[]`)) })
	upstreamMux.HandleFunc("/_cluster/settings", func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(`{}`)) })
	upstream := httptest.NewServer(upstreamMux)
	defer upstream.Close()

	st, err := sqlite.Open(filepath.Join(t.TempDir(), "diagnostics-route.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	cluster, err := st.SaveCluster(domain.Cluster{Name: "test", Endpoint: upstream.URL})
	if err != nil {
		t.Fatal(err)
	}

	req := httptest.NewRequest("GET", fmt.Sprintf("/api/clusters/%d/diagnostics", cluster.ID), nil)
	res := httptest.NewRecorder()
	New(st, st, st).Handler().ServeHTTP(res, req)
	if res.Code != http.StatusOK {
		t.Fatalf("diagnostics route returned %d: %s", res.Code, res.Body.String())
	}
	if !strings.Contains(res.Body.String(), `"cluster_id"`) || !strings.Contains(res.Body.String(), `"findings"`) {
		t.Fatalf("unexpected diagnostics response: %s", res.Body.String())
	}
}
