package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/sdevit/esinspector/internal/cluster"
	"strings"

	"github.com/sdevit/esinspector/internal/inspection"
	"github.com/sdevit/esinspector/internal/store"
)

type Server struct {
	Store          *store.Store
	Mux            *http.ServeMux
	modeMu         sync.Mutex
	operationModes map[int64]time.Time
}

func New(s *store.Store) *Server {
	v := &Server{Store: s, Mux: http.NewServeMux(), operationModes: map[int64]time.Time{}}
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
	if len(parts) >= 2 && parts[1] == "devtools" {
		s.devtools(w, r, cl, id, parts[2:])
		return
	}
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
	case "index-detail":
		if r.Method != http.MethodGet {
			method(w)
			return
		}
		name := r.URL.Query().Get("name")
		v, e := cl.IndexDetail(ctx, name)
		if e != nil {
			fail(w, 502, e)
			return
		}
		write(w, 200, v)
	case "explorer":
		if r.Method != http.MethodGet {
			method(w)
			return
		}
		v, e := cl.Explorer(ctx)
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
		findings := inspection.Default().Run(inspection.Snapshot{Overview: o, Indices: indices})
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

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
		next.ServeHTTP(w, r)
	})
}
