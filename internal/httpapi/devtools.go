package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/sdevit/esinspector/internal/cluster"
	"github.com/sdevit/esinspector/internal/store"
)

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
