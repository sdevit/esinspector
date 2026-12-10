package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/sdevit/esinspector/internal/cluster"
	"github.com/sdevit/esinspector/internal/store"
)

type Server struct {
	Store *store.Store
	Mux   *http.ServeMux
}

func New(s *store.Store) *Server {
	v := &Server{Store: s, Mux: http.NewServeMux()}
	v.routes()
	return v
}
func (s *Server) Handler() http.Handler { return securityHeaders(s.Mux) }
func (s *Server) routes() {
	s.Mux.HandleFunc("/api/health", func(w http.ResponseWriter, r *http.Request) {
		write(w, 200, map[string]any{"status": "ok", "version": "0.1.0"})
	})
	s.Mux.HandleFunc("/api/clusters", s.clusters)
	s.Mux.HandleFunc("/api/clusters/test", s.testCluster)
	s.Mux.HandleFunc("/api/clusters/", s.clusterRoutes)
}
func (s *Server) clusters(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		rows, e := s.Store.ListClusters()
		if e != nil {
			fail(w, 500, e)
			return
		}
		for i := range rows {
			rows[i].Username = ""
			rows[i].Password = ""
			rows[i].APIKey = ""
		}
		write(w, 200, rows)
	case http.MethodPost:
		var c store.Cluster
		if e := decode(r, &c); e != nil {
			fail(w, 400, e)
			return
		}
		if strings.TrimSpace(c.Name) == "" {
			fail(w, 400, errors.New("name is required"))
			return
		}
		if _, e := cluster.New(c); e != nil {
			fail(w, 400, e)
			return
		}
		meta, e := s.test(c)
		if e != nil {
			fail(w, 502, e)
			return
		}
		c.Version, _ = meta["version"].(string)
		c.Distribution, _ = meta["distribution"].(string)
		saved, e := s.Store.SaveCluster(c)
		if e != nil {
			fail(w, 500, e)
			return
		}
		saved.Username = ""
		saved.Password = ""
		saved.APIKey = ""
		write(w, 201, saved)
	default:
		method(w)
	}
}
func (s *Server) testCluster(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		method(w)
		return
	}
	var c store.Cluster
	if e := decode(r, &c); e != nil {
		fail(w, 400, e)
		return
	}
	meta, e := s.test(c)
	if e != nil {
		fail(w, 502, e)
		return
	}
	write(w, 200, meta)
}
func (s *Server) test(c store.Cluster) (map[string]any, error) {
	cl, e := cluster.New(c)
	if e != nil {
		return nil, e
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	return cl.Test(ctx)
}
func (s *Server) clusterRoutes(w http.ResponseWriter, r *http.Request) {
	parts := strings.Split(strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/clusters/"), "/"), "/")
	if len(parts) == 0 {
		return
	}
	id, e := strconv.ParseInt(parts[0], 10, 64)
	if e != nil || id <= 0 {
		fail(w, 400, errors.New("invalid cluster id"))
		return
	}
	if len(parts) == 1 && r.Method == http.MethodDelete {
		if e = s.Store.DeleteCluster(id); e != nil {
			fail(w, 500, e)
			return
		}
		write(w, 200, map[string]bool{"deleted": true})
		return
	}
	c, e := s.Store.GetCluster(id)
	if e != nil {
		fail(w, 404, errors.New("cluster not found"))
		return
	}
	cl, e := cluster.New(c)
	if e != nil {
		fail(w, 500, e)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	if len(parts) != 2 {
		fail(w, 404, errors.New("not found"))
		return
	}
	switch parts[1] {
	case "overview":
		if r.Method != http.MethodGet {
			method(w)
			return
		}
		v, e := cl.Overview(ctx)
		if e != nil {
			fail(w, 502, e)
			return
		}
		write(w, 200, v)
	case "indices":
		if r.Method != http.MethodGet {
			method(w)
			return
		}
		v, e := cl.Indices(ctx)
		if e != nil {
			fail(w, 502, e)
			return
		}
		write(w, 200, v)
	case "nodes":
		if r.Method != http.MethodGet {
			method(w)
			return
		}
		v, e := cl.Nodes(ctx)
		if e != nil {
			fail(w, 502, e)
			return
		}
		write(w, 200, v)
	case "inspections":
		if r.Method == http.MethodGet {
			v, e := s.Store.ListInspections(id)
			if e != nil {
				fail(w, 500, e)
				return
			}
			write(w, 200, v)
			return
		}
		if r.Method != http.MethodPost {
			method(w)
			return
		}
		o, e := cl.Overview(ctx)
		if e != nil {
			fail(w, 502, e)
			return
		}
		indices, e := cl.Indices(ctx)
		if e != nil {
			fail(w, 502, e)
			return
		}
		findings := inspect(o, indices)
		raw, _ := json.Marshal(findings)
		saved, e := s.Store.SaveInspection(store.Inspection{ClusterID: id, Status: "completed", FindingCount: len(findings), Findings: raw})
		if e != nil {
			fail(w, 500, e)
			return
		}
		write(w, 200, map[string]any{"id": saved.ID, "status": "completed", "finding_count": len(findings), "findings": findings})
	default:
		fail(w, 404, errors.New("not found"))
	}
}

type Finding struct {
	Severity       string `json:"severity"`
	Code           string `json:"code"`
	Title          string `json:"title"`
	Detail         string `json:"detail"`
	Recommendation string `json:"recommendation"`
	Evidence       any    `json:"evidence,omitempty"`
}

func inspect(o cluster.Overview, indices []cluster.Index) []Finding {
	out := []Finding{}
	if o.HeapPercent >= 80 {
		sev := "warning"
		if o.HeapPercent >= 90 {
			sev = "critical"
		}
		out = append(out, Finding{sev, "JVM_HEAP_HIGH", "JVM heap usage is high", fmt.Sprintf("Average JVM heap usage across nodes is %.1f%%.", o.HeapPercent), "Identify the nodes with sustained heap pressure, inspect GC and hot threads, then correlate with shard count, fielddata, request cache and large aggregations.", o.HeapPercent})
	}
	if o.UnassignedShards > 0 {
		out = append(out, Finding{"critical", "SHARDS_UNASSIGNED", "Unassigned shards detected", fmt.Sprintf("The cluster has %d unassigned shards.", o.UnassignedShards), "Inspect _cluster/allocation/explain and resolve disk watermarks, allocation filters, or node capacity before changing allocation settings.", o.UnassignedShards})
	}
	if o.Shards > 1000 {
		out = append(out, Finding{"warning", "SHARD_COUNT_HIGH", "High cluster shard count", fmt.Sprintf("The cluster reports %d shards.", o.Shards), "Review shard sizing and per-node shard density. Consolidate small indices where appropriate; do not force-merge active write indices.", o.Shards})
	}
	for _, i := range indices {
		if i.Docs > 0 && i.DeletedDocs > 100000 && float64(i.DeletedDocs)/float64(i.Docs+i.DeletedDocs) >= 0.2 {
			out = append(out, Finding{"warning", "INDEX_DELETED_DOCS", "High deleted-document ratio", fmt.Sprintf("Index %s has %d deleted documents (%.1f%% of live + deleted docs).", i.Name, i.DeletedDocs, 100*float64(i.DeletedDocs)/float64(i.Docs+i.DeletedDocs)), "Check segment and merge statistics. For read-only indices, evaluate a controlled force-merge after checking disk headroom and I/O impact.", map[string]any{"index": i.Name, "deleted_docs": i.DeletedDocs}})
		}
	}
	if len(out) == 0 {
		out = append(out, Finding{"info", "NO_FINDINGS", "No threshold findings", "The current baseline checks did not detect issues above their configured thresholds.", "Continue monitoring and add scenario-specific inspection rules for your workload.", nil})
	}
	return out
}
func decode(r *http.Request, v any) error {
	defer r.Body.Close()
	return json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(v)
}
func write(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
func fail(w http.ResponseWriter, status int, e error) {
	log.Printf("api error: %v", e)
	write(w, status, map[string]string{"error": e.Error()})
}
func method(w http.ResponseWriter) {
	w.Header().Set("Allow", "GET, POST, DELETE")
	fail(w, 405, errors.New("method not allowed"))
}
func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
		next.ServeHTTP(w, r)
	})
}
