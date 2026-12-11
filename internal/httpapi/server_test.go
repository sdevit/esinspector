package httpapi

import (
	"net/http/httptest"
	"path/filepath"
	"testing"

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
