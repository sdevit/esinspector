package store

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"time"

	_ "modernc.org/sqlite"
)

type Store struct{ DB *sql.DB }
type Cluster struct {
	ID                 int64     `json:"id"`
	Name               string    `json:"name"`
	Endpoint           string    `json:"endpoint"`
	AuthType           string    `json:"auth_type"`
	Username           string    `json:"-"`
	Password           string    `json:"-"`
	APIKey             string    `json:"-"`
	InsecureSkipVerify bool      `json:"insecure_skip_verify"`
	Version            string    `json:"version,omitempty"`
	Distribution       string    `json:"distribution,omitempty"`
	CreatedAt          time.Time `json:"created_at"`
}
type DevtoolsEntry struct {
	ID         int64     `json:"id"`
	ClusterID  int64     `json:"cluster_id"`
	Method     string    `json:"method"`
	Path       string    `json:"path"`
	Body       string    `json:"body"`
	StatusCode int       `json:"status_code"`
	DurationMS int64     `json:"duration_ms"`
	CreatedAt  time.Time `json:"created_at"`
}
type OperationAudit struct {
	ID         int64     `json:"id"`
	ClusterID  int64     `json:"cluster_id"`
	Method     string    `json:"method"`
	Path       string    `json:"path"`
	Body       string    `json:"body"`
	StatusCode int       `json:"status_code"`
	DurationMS int64     `json:"duration_ms"`
	Outcome    string    `json:"outcome"`
	Error      string    `json:"error,omitempty"`
	Confirmed  bool      `json:"confirmed"`
	CreatedAt  time.Time `json:"created_at"`
}
type Inspection struct {
	ID           int64           `json:"id"`
	ClusterID    int64           `json:"cluster_id"`
	Status       string          `json:"status"`
	FindingCount int             `json:"finding_count"`
	Findings     json.RawMessage `json:"findings"`
	CreatedAt    time.Time       `json:"created_at"`
}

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
	schema := `CREATE TABLE IF NOT EXISTS clusters (id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,endpoint TEXT NOT NULL,auth_type TEXT NOT NULL DEFAULT 'none',username TEXT NOT NULL DEFAULT '',password TEXT NOT NULL DEFAULT '',api_key TEXT NOT NULL DEFAULT '',insecure_skip_verify INTEGER NOT NULL DEFAULT 0,version TEXT NOT NULL DEFAULT '',distribution TEXT NOT NULL DEFAULT '',created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE IF NOT EXISTS inspections (id INTEGER PRIMARY KEY AUTOINCREMENT,cluster_id INTEGER NOT NULL REFERENCES clusters(id) ON DELETE CASCADE,status TEXT NOT NULL,finding_count INTEGER NOT NULL DEFAULT 0,findings TEXT NOT NULL DEFAULT '[]',created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS idx_inspections_cluster_created ON inspections(cluster_id,created_at DESC);
 CREATE TABLE IF NOT EXISTS devtools_history (id INTEGER PRIMARY KEY AUTOINCREMENT,cluster_id INTEGER NOT NULL REFERENCES clusters(id) ON DELETE CASCADE,method TEXT NOT NULL,path TEXT NOT NULL,body TEXT NOT NULL DEFAULT '',status_code INTEGER NOT NULL DEFAULT 0,duration_ms INTEGER NOT NULL DEFAULT 0,created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS idx_devtools_cluster_created ON devtools_history(cluster_id,created_at DESC);
 CREATE TABLE IF NOT EXISTS operation_audit (id INTEGER PRIMARY KEY AUTOINCREMENT,cluster_id INTEGER NOT NULL REFERENCES clusters(id) ON DELETE CASCADE,method TEXT NOT NULL,path TEXT NOT NULL,body TEXT NOT NULL DEFAULT '',status_code INTEGER NOT NULL DEFAULT 0,duration_ms INTEGER NOT NULL DEFAULT 0,outcome TEXT NOT NULL,error TEXT NOT NULL DEFAULT '',confirmed INTEGER NOT NULL DEFAULT 0,created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS idx_operation_audit_cluster_created ON operation_audit(cluster_id,created_at DESC);`
	if _, err = db.Exec(schema); err != nil {
		db.Close()
		return nil, err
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
	rows, e := s.DB.Query(`SELECT id,name,endpoint,auth_type,username,password,api_key,insecure_skip_verify,version,distribution,created_at FROM clusters ORDER BY id`)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	out := []Cluster{}
	for rows.Next() {
		var c Cluster
		var skip int
		if e = rows.Scan(&c.ID, &c.Name, &c.Endpoint, &c.AuthType, &c.Username, &c.Password, &c.APIKey, &skip, &c.Version, &c.Distribution, &c.CreatedAt); e != nil {
			return nil, e
		}
		c.InsecureSkipVerify = skip != 0
		out = append(out, c)
	}
	return out, rows.Err()
}
func (s *Store) GetCluster(id int64) (Cluster, error) {
	var c Cluster
	var skip int
	e := s.DB.QueryRow(`SELECT id,name,endpoint,auth_type,username,password,api_key,insecure_skip_verify,version,distribution,created_at FROM clusters WHERE id=?`, id).Scan(&c.ID, &c.Name, &c.Endpoint, &c.AuthType, &c.Username, &c.Password, &c.APIKey, &skip, &c.Version, &c.Distribution, &c.CreatedAt)
	c.InsecureSkipVerify = skip != 0
	return c, e
}
func (s *Store) SaveCluster(c Cluster) (Cluster, error) {
	if c.AuthType == "" {
		c.AuthType = "none"
	}
	res, e := s.DB.Exec(`INSERT INTO clusters(name,endpoint,auth_type,username,password,api_key,insecure_skip_verify,version,distribution) VALUES(?,?,?,?,?,?,?,?,?)`, c.Name, c.Endpoint, c.AuthType, c.Username, c.Password, c.APIKey, boolInt(c.InsecureSkipVerify), c.Version, c.Distribution)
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
