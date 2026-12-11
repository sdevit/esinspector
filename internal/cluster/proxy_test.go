package cluster

import (
	"context"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"github.com/sdevit/esinspector/internal/domain"
)

func TestGlobalProxyRoutesClusterRequests(t *testing.T) {
	var requests atomic.Int32
	proxy := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests.Add(1)
		if r.URL.Scheme != "http" || r.URL.Host != "cluster.invalid" {
			t.Errorf("proxy did not receive absolute target URL: %s", r.URL)
		}
		_, _ = w.Write([]byte(`{"cluster_name":"proxied"}`))
	}))
	defer proxy.Close()
	defer SetGlobalProxy("")
	if err := SetGlobalProxy(proxy.URL); err != nil {
		t.Fatal(err)
	}
	client, err := New(domain.Cluster{Endpoint: "http://cluster.invalid"})
	if err != nil {
		t.Fatal(err)
	}
	var result map[string]any
	if err := client.request(context.Background(), "/", &result); err != nil {
		t.Fatal(err)
	}
	if requests.Load() != 1 || result["cluster_name"] != "proxied" {
		t.Fatalf("proxy was not used: requests=%d result=%v", requests.Load(), result)
	}
}
