package sqlite

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/sdevit/esinspector/internal/domain"
	"github.com/sdevit/esinspector/internal/repository"
	_ "modernc.org/sqlite"
)

type Store struct{ DB *sql.DB }
type Cluster = domain.Cluster
type DevtoolsEntry = domain.DevtoolsEntry
type OperationAudit = domain.OperationAudit
type Inspection = domain.Inspection

func Open(path string) (*Store, error) {
	if path != ":memory:" {
		if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			return nil, err
		}
	}
	db, err := sql.Open("sqlite", path+"?_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)&_pragma=foreign_keys(1)")
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	schema := `CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS clusters (id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,endpoint TEXT NOT NULL,auth_type TEXT NOT NULL DEFAULT 'none',username TEXT NOT NULL DEFAULT '',password TEXT NOT NULL DEFAULT '',api_key TEXT NOT NULL DEFAULT '',insecure_skip_verify INTEGER NOT NULL DEFAULT 0,version TEXT NOT NULL DEFAULT '',distribution TEXT NOT NULL DEFAULT '',engine TEXT NOT NULL DEFAULT '',created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE IF NOT EXISTS inspections (id INTEGER PRIMARY KEY AUTOINCREMENT,cluster_id INTEGER NOT NULL REFERENCES clusters(id) ON DELETE CASCADE,status TEXT NOT NULL,finding_count INTEGER NOT NULL DEFAULT 0,findings TEXT NOT NULL DEFAULT '[]',created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS idx_inspections_cluster_created ON inspections(cluster_id,created_at DESC);
 CREATE TABLE IF NOT EXISTS diagnostic_runs (id INTEGER PRIMARY KEY AUTOINCREMENT,cluster_id INTEGER NOT NULL REFERENCES clusters(id) ON DELETE CASCADE,generated_at DATETIME NOT NULL,finding_count INTEGER NOT NULL,critical_count INTEGER NOT NULL,warning_count INTEGER NOT NULL,info_count INTEGER NOT NULL,report TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS idx_diagnostic_runs_cluster_generated ON diagnostic_runs(cluster_id,generated_at DESC,id DESC);
 CREATE TABLE IF NOT EXISTS diagnostic_rule_configs (cluster_id INTEGER PRIMARY KEY REFERENCES clusters(id) ON DELETE CASCADE,rules TEXT NOT NULL,updated_at DATETIME NOT NULL);
 CREATE TABLE IF NOT EXISTS diagnostic_interventions (id INTEGER PRIMARY KEY AUTOINCREMENT,cluster_id INTEGER NOT NULL REFERENCES clusters(id) ON DELETE CASCADE,root_cause_id TEXT NOT NULL,occurred_at DATETIME NOT NULL,title TEXT NOT NULL,action TEXT NOT NULL,notes TEXT NOT NULL DEFAULT '',control_node_ids TEXT NOT NULL DEFAULT '[]',confounders TEXT NOT NULL DEFAULT '{}',created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS idx_diagnostic_interventions_cluster_occurred ON diagnostic_interventions(cluster_id,occurred_at DESC,id DESC);
 CREATE TABLE IF NOT EXISTS diagnostic_root_cause_reviews (id INTEGER PRIMARY KEY AUTOINCREMENT,cluster_id INTEGER NOT NULL REFERENCES clusters(id) ON DELETE CASCADE,root_cause_id TEXT NOT NULL,kind TEXT NOT NULL,outcome TEXT NOT NULL,predicted_confidence REAL NOT NULL,notes TEXT NOT NULL DEFAULT '',reviewed_at DATETIME NOT NULL,created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS idx_diagnostic_root_cause_reviews_cluster_created ON diagnostic_root_cause_reviews(cluster_id,created_at DESC,id DESC);
 CREATE TABLE IF NOT EXISTS devtools_history (id INTEGER PRIMARY KEY AUTOINCREMENT,cluster_id INTEGER NOT NULL REFERENCES clusters(id) ON DELETE CASCADE,method TEXT NOT NULL,path TEXT NOT NULL,body TEXT NOT NULL DEFAULT '',status_code INTEGER NOT NULL DEFAULT 0,duration_ms INTEGER NOT NULL DEFAULT 0,created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS idx_devtools_cluster_created ON devtools_history(cluster_id,created_at DESC);
 CREATE TABLE IF NOT EXISTS operation_audit (id INTEGER PRIMARY KEY AUTOINCREMENT,cluster_id INTEGER NOT NULL REFERENCES clusters(id) ON DELETE CASCADE,method TEXT NOT NULL,path TEXT NOT NULL,body TEXT NOT NULL DEFAULT '',status_code INTEGER NOT NULL DEFAULT 0,duration_ms INTEGER NOT NULL DEFAULT 0,outcome TEXT NOT NULL,error TEXT NOT NULL DEFAULT '',confirmed INTEGER NOT NULL DEFAULT 0,created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS idx_operation_audit_cluster_created ON operation_audit(cluster_id,created_at DESC);`
	if _, err = db.Exec(schema); err != nil {
		db.Close()
		return nil, err
	}
	// Idempotent schema upgrades preserve existing cluster and diagnostic data.
	for _, migration := range []struct{ table, name, statement string }{
		{"clusters", "engine", `ALTER TABLE clusters ADD COLUMN engine TEXT NOT NULL DEFAULT ''`},
		{"diagnostic_interventions", "control_node_ids", `ALTER TABLE diagnostic_interventions ADD COLUMN control_node_ids TEXT NOT NULL DEFAULT '[]'`},
		{"diagnostic_interventions", "confounders", `ALTER TABLE diagnostic_interventions ADD COLUMN confounders TEXT NOT NULL DEFAULT '{}'`},
	} {
		rows, queryErr := db.Query(`PRAGMA table_info(` + migration.table + `)`)
		if queryErr != nil {
			db.Close()
			return nil, queryErr
		}
		found := false
		for rows.Next() {
			var cid, notnull, pk int
			var name, typ string
			var dflt sql.NullString
			if scanErr := rows.Scan(&cid, &name, &typ, &notnull, &dflt, &pk); scanErr != nil {
				rows.Close()
				db.Close()
				return nil, scanErr
			}
			if name == migration.name {
				found = true
			}
		}
		rowsErr := rows.Err()
		rows.Close()
		if rowsErr != nil {
			db.Close()
			return nil, rowsErr
		}
		if !found {
			if _, err = db.Exec(migration.statement); err != nil {
				db.Close()
				return nil, err
			}
		}
	}
	if path != ":memory:" {
		if err := os.Chmod(path, 0600); err != nil {
			db.Close()
			return nil, err
		}
	}
	return &Store{DB: db}, nil
}
func (s *Store) Close() error { return s.DB.Close() }
func (s *Store) ListClusters() ([]Cluster, error) {
	rows, e := s.DB.Query(`SELECT id,name,endpoint,auth_type,username,password,api_key,insecure_skip_verify,version,distribution,engine,created_at FROM clusters ORDER BY id`)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	out := []Cluster{}
	for rows.Next() {
		var c Cluster
		var skip int
		if e = rows.Scan(&c.ID, &c.Name, &c.Endpoint, &c.AuthType, &c.Username, &c.Password, &c.APIKey, &skip, &c.Version, &c.Distribution, &c.Engine, &c.CreatedAt); e != nil {
			return nil, e
		}
		c.InsecureSkipVerify = skip != 0
		c.Engine = normalizedEngine(c.Engine, c.Distribution)
		out = append(out, c)
	}
	return out, rows.Err()
}
func (s *Store) GetCluster(id int64) (Cluster, error) {
	var c Cluster
	var skip int
	e := s.DB.QueryRow(`SELECT id,name,endpoint,auth_type,username,password,api_key,insecure_skip_verify,version,distribution,engine,created_at FROM clusters WHERE id=?`, id).Scan(&c.ID, &c.Name, &c.Endpoint, &c.AuthType, &c.Username, &c.Password, &c.APIKey, &skip, &c.Version, &c.Distribution, &c.Engine, &c.CreatedAt)
	if errors.Is(e, sql.ErrNoRows) {
		return c, repository.ErrNotFound
	}
	c.InsecureSkipVerify = skip != 0
	c.Engine = normalizedEngine(c.Engine, c.Distribution)
	return c, e
}

func normalizedEngine(engine, distribution string) string {
	if engine != "" {
		return engine
	}
	switch strings.ToLower(distribution) {
	case "elasticsearch", "elasticsearch oss":
		return "elasticsearch"
	case "opensearch":
		return "opensearch"
	case "easysearch":
		return "easysearch"
	default:
		return ""
	}
}

func (s *Store) SaveCluster(c Cluster) (Cluster, error) {
	if c.AuthType == "" {
		c.AuthType = "none"
	}
	res, e := s.DB.Exec(`INSERT INTO clusters(name,endpoint,auth_type,username,password,api_key,insecure_skip_verify,version,distribution,engine) VALUES(?,?,?,?,?,?,?,?,?,?)`, c.Name, c.Endpoint, c.AuthType, c.Username, c.Password, c.APIKey, boolInt(c.InsecureSkipVerify), c.Version, c.Distribution, c.Engine)
	if e != nil {
		return c, e
	}
	c.ID, _ = res.LastInsertId()
	c.CreatedAt = time.Now().UTC()
	return c, nil
}
func (s *Store) DeleteCluster(id int64) error {
	_, e := s.DB.Exec(`DELETE FROM clusters WHERE id=?`, id)
	return e
}
func (s *Store) SaveInspection(i Inspection) (Inspection, error) {
	res, e := s.DB.Exec(`INSERT INTO inspections(cluster_id,status,finding_count,findings) VALUES(?,?,?,?)`, i.ClusterID, i.Status, i.FindingCount, string(i.Findings))
	if e != nil {
		return i, e
	}
	i.ID, _ = res.LastInsertId()
	return i, nil
}
func (s *Store) ListInspections(id int64) ([]Inspection, error) {
	rows, e := s.DB.Query(`SELECT id,cluster_id,status,finding_count,findings,created_at FROM inspections WHERE cluster_id=? ORDER BY created_at DESC LIMIT 100`, id)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	out := []Inspection{}
	for rows.Next() {
		var i Inspection
		var raw string
		if e = rows.Scan(&i.ID, &i.ClusterID, &i.Status, &i.FindingCount, &raw, &i.CreatedAt); e != nil {
			return nil, e
		}
		i.Findings = json.RawMessage(raw)
		out = append(out, i)
	}
	return out, rows.Err()
}
func boolInt(v bool) int {
	if v {
		return 1
	}
	return 0
}
func (s *Store) String() string { return fmt.Sprintf("sqlite(%p)", s.DB) }

func (s *Store) SaveDevtoolsEntry(e DevtoolsEntry) (DevtoolsEntry, error) {
	res, err := s.DB.Exec(`INSERT INTO devtools_history(cluster_id,method,path,body,status_code,duration_ms) VALUES(?,?,?,?,?,?)`, e.ClusterID, e.Method, e.Path, e.Body, e.StatusCode, e.DurationMS)
	if err != nil {
		return e, err
	}
	e.ID, _ = res.LastInsertId()
	e.CreatedAt = time.Now().UTC()
	return e, nil
}
func (s *Store) ListDevtoolsHistory(clusterID int64) ([]DevtoolsEntry, error) {
	rows, err := s.DB.Query(`SELECT id,cluster_id,method,path,body,status_code,duration_ms,created_at FROM devtools_history WHERE cluster_id=? ORDER BY created_at DESC,id DESC LIMIT 100`, clusterID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []DevtoolsEntry{}
	for rows.Next() {
		var e DevtoolsEntry
		if err = rows.Scan(&e.ID, &e.ClusterID, &e.Method, &e.Path, &e.Body, &e.StatusCode, &e.DurationMS, &e.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

func (s *Store) SaveOperationAudit(e OperationAudit) (OperationAudit, error) {
	res, err := s.DB.Exec(`INSERT INTO operation_audit(cluster_id,method,path,body,status_code,duration_ms,outcome,error,confirmed) VALUES(?,?,?,?,?,?,?,?,?)`, e.ClusterID, e.Method, e.Path, e.Body, e.StatusCode, e.DurationMS, e.Outcome, e.Error, e.Confirmed)
	if err != nil {
		return e, err
	}
	e.ID, _ = res.LastInsertId()
	e.CreatedAt = time.Now().UTC()
	return e, nil
}
func (s *Store) ListOperationAudit(clusterID int64) ([]OperationAudit, error) {
	rows, err := s.DB.Query(`SELECT id,cluster_id,method,path,body,status_code,duration_ms,outcome,error,confirmed,created_at FROM operation_audit WHERE cluster_id=? ORDER BY created_at DESC,id DESC LIMIT 200`, clusterID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []OperationAudit{}
	for rows.Next() {
		var e OperationAudit
		var confirmed int
		if err = rows.Scan(&e.ID, &e.ClusterID, &e.Method, &e.Path, &e.Body, &e.StatusCode, &e.DurationMS, &e.Outcome, &e.Error, &confirmed, &e.CreatedAt); err != nil {
			return nil, err
		}
		e.Confirmed = confirmed != 0
		out = append(out, e)
	}
	return out, rows.Err()
}

var _ repository.Repository = (*Store)(nil)

func (s *Store) SaveDiagnosticRun(run domain.DiagnosticRun) (domain.DiagnosticRun, error) {
	tx, err := s.DB.Begin()
	if err != nil {
		return run, err
	}
	defer tx.Rollback()
	res, err := tx.Exec(`INSERT INTO diagnostic_runs(cluster_id,generated_at,finding_count,critical_count,warning_count,info_count,report) VALUES(?,?,?,?,?,?,?)`, run.ClusterID, run.GeneratedAt, run.FindingCount, run.Summary.Critical, run.Summary.Warning, run.Summary.Info, string(run.Report))
	if err != nil {
		return run, err
	}
	run.ID, err = res.LastInsertId()
	if err != nil {
		return run, err
	}
	// Keep a bounded per-cluster history so repeated scheduled/manual runs cannot
	// grow the local database without limit.
	if _, err = tx.Exec(`DELETE FROM diagnostic_runs WHERE cluster_id=? AND id NOT IN (SELECT id FROM diagnostic_runs WHERE cluster_id=? ORDER BY generated_at DESC,id DESC LIMIT 500)`, run.ClusterID, run.ClusterID); err != nil {
		return run, err
	}
	if err = tx.Commit(); err != nil {
		return run, err
	}
	return run, nil
}

func (s *Store) ListDiagnosticRuns(clusterID int64, limit int) ([]domain.DiagnosticRun, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	rows, err := s.DB.Query(`SELECT id,cluster_id,generated_at,finding_count,critical_count,warning_count,info_count,report FROM diagnostic_runs WHERE cluster_id=? ORDER BY generated_at DESC,id DESC LIMIT ?`, clusterID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.DiagnosticRun, 0)
	for rows.Next() {
		var v domain.DiagnosticRun
		var raw string
		if err = rows.Scan(&v.ID, &v.ClusterID, &v.GeneratedAt, &v.FindingCount, &v.Summary.Critical, &v.Summary.Warning, &v.Summary.Info, &raw); err != nil {
			return nil, err
		}
		v.Report = json.RawMessage(raw)
		out = append(out, v)
	}
	return out, rows.Err()
}
func (s *Store) GetDiagnosticRun(clusterID, runID int64) (domain.DiagnosticRun, error) {
	var v domain.DiagnosticRun
	var raw string
	err := s.DB.QueryRow(`SELECT id,cluster_id,generated_at,finding_count,critical_count,warning_count,info_count,report FROM diagnostic_runs WHERE cluster_id=? AND id=?`, clusterID, runID).Scan(&v.ID, &v.ClusterID, &v.GeneratedAt, &v.FindingCount, &v.Summary.Critical, &v.Summary.Warning, &v.Summary.Info, &raw)
	if errors.Is(err, sql.ErrNoRows) {
		return v, repository.ErrNotFound
	}
	if err != nil {
		return v, err
	}
	v.Report = json.RawMessage(raw)
	return v, nil
}
func (s *Store) GetDiagnosticRuleConfig(clusterID int64) (domain.DiagnosticRuleConfig, error) {
	var v domain.DiagnosticRuleConfig
	var raw string
	err := s.DB.QueryRow(`SELECT rules,updated_at FROM diagnostic_rule_configs WHERE cluster_id=?`, clusterID).Scan(&raw, &v.UpdatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return domain.DiagnosticRuleConfig{ClusterID: clusterID, Rules: map[string]domain.DiagnosticRuleSetting{}}, nil
	}
	if err != nil {
		return v, err
	}
	v.ClusterID = clusterID
	if err = json.Unmarshal([]byte(raw), &v.Rules); err != nil {
		return v, err
	}
	return v, nil
}
func (s *Store) SaveDiagnosticRuleConfig(v domain.DiagnosticRuleConfig) (domain.DiagnosticRuleConfig, error) {
	if v.Rules == nil {
		v.Rules = map[string]domain.DiagnosticRuleSetting{}
	}
	v.UpdatedAt = time.Now().UTC()
	raw, err := json.Marshal(v.Rules)
	if err != nil {
		return v, err
	}
	_, err = s.DB.Exec(`INSERT INTO diagnostic_rule_configs(cluster_id,rules,updated_at) VALUES(?,?,?) ON CONFLICT(cluster_id) DO UPDATE SET rules=excluded.rules,updated_at=excluded.updated_at`, v.ClusterID, string(raw), v.UpdatedAt)
	return v, err
}

var _ repository.DiagnosticsRepository = (*Store)(nil)

func (s *Store) SaveDiagnosticIntervention(v domain.DiagnosticIntervention) (domain.DiagnosticIntervention, error) {
	v.RootCauseID, v.Title, v.Action, v.Notes = strings.TrimSpace(v.RootCauseID), strings.TrimSpace(v.Title), strings.TrimSpace(v.Action), strings.TrimSpace(v.Notes)
	if v.OccurredAt.IsZero() {
		return v, fmt.Errorf("intervention occurred_at is required")
	}
	if v.RootCauseID == "" || v.Title == "" || v.Action == "" {
		return v, fmt.Errorf("root_cause_id, title and action are required")
	}
	if len(v.Title) > 256 || len(v.Action) > 4096 || len(v.Notes) > 4096 {
		return v, fmt.Errorf("intervention title, action or notes exceed the allowed length")
	}
	controlIDs, err := json.Marshal(v.ControlNodeIDs)
	if err != nil {
		return v, err
	}
	confounders, err := json.Marshal(v.Confounders)
	if err != nil {
		return v, err
	}
	res, err := s.DB.Exec(`INSERT INTO diagnostic_interventions(cluster_id,root_cause_id,occurred_at,title,action,notes,control_node_ids,confounders) VALUES(?,?,?,?,?,?,?,?)`, v.ClusterID, v.RootCauseID, v.OccurredAt.UTC(), v.Title, v.Action, v.Notes, string(controlIDs), string(confounders))
	if err != nil {
		return v, err
	}
	v.ID, err = res.LastInsertId()
	if err != nil {
		return v, err
	}
	v.CreatedAt = time.Now().UTC()
	return v, nil
}

func (s *Store) ListDiagnosticInterventions(clusterID int64, rootCauseID string) ([]domain.DiagnosticIntervention, error) {
	query := `SELECT id,cluster_id,root_cause_id,occurred_at,title,action,notes,control_node_ids,confounders,created_at FROM diagnostic_interventions WHERE cluster_id=?`
	args := []any{clusterID}
	if rootCauseID != "" {
		query += ` AND root_cause_id=?`
		args = append(args, rootCauseID)
	}
	query += ` ORDER BY occurred_at DESC,id DESC LIMIT 200`
	rows, err := s.DB.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.DiagnosticIntervention, 0)
	for rows.Next() {
		var v domain.DiagnosticIntervention
		var controlIDs, confounders string
		if err = rows.Scan(&v.ID, &v.ClusterID, &v.RootCauseID, &v.OccurredAt, &v.Title, &v.Action, &v.Notes, &controlIDs, &confounders, &v.CreatedAt); err != nil {
			return nil, err
		}
		_ = json.Unmarshal([]byte(controlIDs), &v.ControlNodeIDs)
		_ = json.Unmarshal([]byte(confounders), &v.Confounders)
		out = append(out, v)
	}
	return out, rows.Err()
}

func (s *Store) SaveDiagnosticRootCauseReview(v domain.DiagnosticRootCauseReview) (domain.DiagnosticRootCauseReview, error) {
	v.RootCauseID, v.Kind, v.Outcome, v.Notes = strings.TrimSpace(v.RootCauseID), strings.TrimSpace(v.Kind), strings.TrimSpace(v.Outcome), strings.TrimSpace(v.Notes)
	if v.ClusterID <= 0 || v.RootCauseID == "" || v.Kind == "" || (v.Outcome != "confirmed" && v.Outcome != "rejected" && v.Outcome != "inconclusive") {
		return v, fmt.Errorf("cluster, root cause, kind and a valid review outcome are required")
	}
	if v.PredictedConfidence < 0 || v.PredictedConfidence > 1 || len(v.Notes) > 4096 || v.ReviewedAt.IsZero() {
		return v, fmt.Errorf("invalid predicted confidence, notes or reviewed_at")
	}
	res, err := s.DB.Exec(`INSERT INTO diagnostic_root_cause_reviews(cluster_id,root_cause_id,kind,outcome,predicted_confidence,notes,reviewed_at) VALUES(?,?,?,?,?,?,?)`, v.ClusterID, v.RootCauseID, v.Kind, v.Outcome, v.PredictedConfidence, v.Notes, v.ReviewedAt.UTC())
	if err != nil {
		return v, err
	}
	v.ID, err = res.LastInsertId()
	if err != nil {
		return v, err
	}
	v.CreatedAt = time.Now().UTC()
	return v, nil
}

func (s *Store) ListDiagnosticRootCauseReviews(clusterID int64) ([]domain.DiagnosticRootCauseReview, error) {
	query := `SELECT id,cluster_id,root_cause_id,kind,outcome,predicted_confidence,notes,reviewed_at,created_at FROM diagnostic_root_cause_reviews`
	args := []any{}
	if clusterID > 0 {
		query += ` WHERE cluster_id=?`
		args = append(args, clusterID)
	}
	query += ` ORDER BY reviewed_at DESC,id DESC LIMIT 5000`
	rows, err := s.DB.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.DiagnosticRootCauseReview, 0)
	for rows.Next() {
		var v domain.DiagnosticRootCauseReview
		if err := rows.Scan(&v.ID, &v.ClusterID, &v.RootCauseID, &v.Kind, &v.Outcome, &v.PredictedConfidence, &v.Notes, &v.ReviewedAt, &v.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

// GetAppSetting returns a persisted application-wide setting.
func (s *Store) GetAppSetting(key string) (string, error) {
	var value string
	err := s.DB.QueryRow(`SELECT value FROM app_settings WHERE key=?`, key).Scan(&value)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return value, err
}

// SaveAppSetting atomically upserts a persisted application-wide setting.
func (s *Store) SaveAppSetting(key, value string) error {
	_, err := s.DB.Exec(`INSERT INTO app_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, key, value)
	return err
}
