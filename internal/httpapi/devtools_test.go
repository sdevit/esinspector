package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"github.com/sdevit/esinspector/internal/store"
)

func TestValidateDevtoolsRequestPolicy(t *testing.T) {
	cases := []struct {
		name string
		in   devtoolsRequest
		ok   bool
	}{
		{"health GET", devtoolsRequest{Method: "GET", Path: "/_cluster/health"}, true},
		{"allocation explain GET", devtoolsRequest{Method: "GET", Path: "/_cluster/allocation/explain"}, true},
		{"search POST", devtoolsRequest{Method: "POST", Path: "/logs-*/_search", Body: `{"query":{"match_all":{}}}`}, true},
		{"count POST", devtoolsRequest{Method: "POST", Path: "/logs/_count", Body: `{}`}, true},
		{"delete index", devtoolsRequest{Method: "DELETE", Path: "/logs"}, false},
		{"delete by query", devtoolsRequest{Method: "POST", Path: "/logs/_delete_by_query", Body: `{}`}, false},
		{"bulk", devtoolsRequest{Method: "POST", Path: "/_bulk", Body: `{}`}, false},
		{"cluster settings mutation", devtoolsRequest{Method: "PUT", Path: "/_cluster/settings"}, false},
		{"absolute URL", devtoolsRequest{Method: "GET", Path: "http://evil.example/"}, false},
		{"invalid JSON", devtoolsRequest{Method: "POST", Path: "/logs/_search", Body: `{broken`}, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := validateDevtoolsRequest(tc.in)
			if (err == nil) != tc.ok {
				t.Fatalf("valid=%v err=%v", tc.ok, err)
			}
		})
	}
}
func TestDevtoolsExecutesAndPersistsHistory(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" || r.URL.Path != "/logs/_search" {
			t.Errorf("unexpected upstream request: %s %s", r.Method, r.URL)
		}
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Error(err)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"hits":{"total":{"value":0}}}`))
	}))
	defer upstream.Close()
	st, err := store.Open(filepath.Join(t.TempDir(), "devtools.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	c, err := st.SaveCluster(store.Cluster{Name: "test", Endpoint: upstream.URL, AuthType: "none"})
	if err != nil {
		t.Fatal(err)
	}
	srv := New(st)
	payload, _ := json.Marshal(devtoolsRequest{Method: "POST", Path: "/logs/_search", Body: `{"query":{"match_all":{}}}`})
	req := httptest.NewRequest("POST", "/api/clusters/"+itoa(c.ID)+"/devtools", strings.NewReader(string(payload)))
	rec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, req)
	if rec.Code != 200 {
		t.Fatalf("status %d: %s", rec.Code, rec.Body.String())
	}
	history, err := st.ListDevtoolsHistory(c.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(history) != 1 || history[0].Path != "/logs/_search" || history[0].StatusCode != 200 {
		t.Fatalf("unexpected history: %+v", history)
	}
}
func itoa(v int64) string { return strconv.FormatInt(v, 10) }
