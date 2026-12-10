package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/sdevit/esinspector/internal/cluster"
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

type devtoolsRequest struct {
	Method    string `json:"method"`
	Path      string `json:"path"`
	Body      string `json:"body"`
	Confirmed bool   `json:"confirmed"`
}

func (s *Server) devtools(w http.ResponseWriter, r *http.Request, cl *cluster.Client, clusterID int64, tail []string) {
	if len(tail) == 1 && tail[0] == "mode" {
		if r.Method == http.MethodGet {
			s.modeMu.Lock()
			until, ok := s.operationModes[clusterID]
			if ok && time.Now().After(until) {
				delete(s.operationModes, clusterID)
				ok = false
			}
			s.modeMu.Unlock()
			write(w, 200, map[string]any{"enabled": ok, "expires_at": until})
			return
		}
		if r.Method == http.MethodDelete {
			s.modeMu.Lock()
			delete(s.operationModes, clusterID)
			s.modeMu.Unlock()
			write(w, 200, map[string]bool{"enabled": false})
			return
		}
		if r.Method == http.MethodPost {
			var in struct {
				Confirm bool `json:"confirm"`
			}
			if err := decode(r, &in); err != nil || !in.Confirm {
				fail(w, 400, errors.New("explicit confirmation is required to enable operation mode"))
				return
			}
			expires := time.Now().Add(15 * time.Minute)
			s.modeMu.Lock()
			s.operationModes[clusterID] = expires
			s.modeMu.Unlock()
			write(w, 200, map[string]any{"enabled": true, "expires_at": expires})
			return
		}
		method(w)
		return
	}
	if len(tail) == 1 && tail[0] == "audit" {
		if r.Method != http.MethodGet {
			method(w)
			return
		}
		rows, err := s.Store.ListOperationAudit(clusterID)
		if err != nil {
			fail(w, 500, err)
			return
		}
		write(w, 200, rows)
		return
	}
	if len(tail) == 1 && tail[0] == "history" {
		if r.Method != http.MethodGet {
			method(w)
			return
		}
		rows, err := s.Store.ListDevtoolsHistory(clusterID)
		if err != nil {
			fail(w, 500, err)
			return
		}
		write(w, 200, rows)
		return
	}
	if len(tail) != 0 {
		fail(w, 404, errors.New("not found"))
		return
	}
	if r.Method != http.MethodPost {
		method(w)
		return
	}
	var in devtoolsRequest
	if err := decode(r, &in); err != nil {
		fail(w, 400, err)
		return
	}
	in.Method = strings.ToUpper(strings.TrimSpace(in.Method))
	in.Path = strings.TrimSpace(in.Path)
	if err := validateDevtoolsPath(in.Path); err != nil {
		fail(w, 400, err)
		return
	}
	mutation := isMutationRequest(in.Method, in.Path)
	if !mutation {
		if err := validateReadOnlyDevtoolsRequest(in); err != nil {
			fail(w, 400, err)
			return
		}
	} else {
		s.modeMu.Lock()
		until, enabled := s.operationModes[clusterID]
		if enabled && time.Now().After(until) {
			delete(s.operationModes, clusterID)
			enabled = false
		}
		s.modeMu.Unlock()
		if !enabled || !in.Confirmed {
			audit := store.OperationAudit{ClusterID: clusterID, Method: in.Method, Path: in.Path, Body: in.Body, Outcome: "blocked", Error: "operation mode disabled or per-request confirmation missing", Confirmed: in.Confirmed}
			_, _ = s.Store.SaveOperationAudit(audit)
			fail(w, 403, errors.New("operation blocked: enable operation mode and confirm this request"))
			return
		}
	}
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	status, body, duration, err := cl.Execute(ctx, in.Method, in.Path, in.Body)
	entry := store.DevtoolsEntry{ClusterID: clusterID, Method: in.Method, Path: in.Path, Body: in.Body, StatusCode: status, DurationMS: duration.Milliseconds()}
	if _, saveErr := s.Store.SaveDevtoolsEntry(entry); saveErr != nil {
		log.Printf("save devtools history: %v", saveErr)
	}
	if mutation {
		outcome := "success"
		errText := ""
		if err != nil {
			outcome = "failed"
			errText = err.Error()
		} else if status < 200 || status >= 300 {
			outcome = "http_error"
		}
		if _, auditErr := s.Store.SaveOperationAudit(store.OperationAudit{ClusterID: clusterID, Method: in.Method, Path: in.Path, Body: in.Body, StatusCode: status, DurationMS: duration.Milliseconds(), Outcome: outcome, Error: errText, Confirmed: true}); auditErr != nil {
			log.Printf("save operation audit: %v", auditErr)
		}
	}
	if err != nil {
		fail(w, 502, err)
		return
	}
	write(w, 200, map[string]any{"status": status, "duration_ms": duration.Milliseconds(), "body": body})
}
func isMutationRequest(method, path string) bool {
	return method != "GET" && !(method == "POST" && isReadOnlyPost(path))
}
func isReadOnlyPost(path string) bool {
	p := strings.ToLower(path)
	for _, suffix := range []string{"/_search", "/_count", "/_msearch", "/_field_caps", "/_validate/query", "/_analyze", "/_terms_enum", "/_rank_eval", "/_search_shards", "/_cluster/allocation/explain"} {
		if strings.HasSuffix(p, suffix) {
			return true
		}
	}
	return false
}
func validateDevtoolsPath(path string) error {
	u, err := url.ParseRequestURI(path)
	if err != nil || u.IsAbs() || u.Host != "" || !strings.HasPrefix(u.Path, "/") || strings.HasPrefix(u.Path, "//") || u.Fragment != "" || strings.Contains(u.Path, "..") || strings.Contains(u.Path, "\\") {
		return errors.New("enter a valid cluster-relative API path")
	}
	return nil
}
func validateReadOnlyDevtoolsRequest(in devtoolsRequest) error {
	if in.Method != "GET" && !(in.Method == "POST" && isReadOnlyPost(in.Path)) {
		return errors.New("request is not in the read-only API allowlist; enable operation mode to execute changes")
	}
	if in.Body != "" {
		var value any
		if err := json.Unmarshal([]byte(in.Body), &value); err != nil {
			return fmt.Errorf("request body must be valid JSON: %w", err)
		}
	}
	return nil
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
