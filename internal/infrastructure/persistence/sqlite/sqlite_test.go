package sqlite

import (
	"database/sql"
	"encoding/json"
	"errors"
	"github.com/sdevit/esinspector/internal/domain"
	"time"

	"github.com/sdevit/esinspector/internal/repository"
	"path/filepath"
	"testing"
)

func TestClusterAndInspectionPersistence(t *testing.T) {
	s, err := Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	c, err := s.SaveCluster(Cluster{Name: "local", Endpoint: "http://127.0.0.1:9200", AuthType: "none"})
	if err != nil {
		t.Fatal(err)
	}
	got, err := s.GetCluster(c.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.Name != "local" || got.Engine != "" {
		t.Fatalf("unexpected cluster: %+v", got)
	}
	raw := json.RawMessage(`[{"code":"OK"}]`)
	i, err := s.SaveInspection(Inspection{ClusterID: c.ID, Status: "completed", FindingCount: 1, Findings: raw})
	if err != nil {
		t.Fatal(err)
	}
	rows, err := s.ListInspections(c.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 1 || rows[0].ID != i.ID || rows[0].FindingCount != 1 {
		t.Fatalf("unexpected inspection history: %+v", rows)
	}
	if err = s.DeleteCluster(c.ID); err != nil {
		t.Fatal(err)
	}
}

func TestClusterEnginePersists(t *testing.T) {
	store, err := Open(filepath.Join(t.TempDir(), "engine.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	created, err := store.SaveCluster(Cluster{Name: "easy", Endpoint: "http://127.0.0.1:9200", Distribution: "Easysearch", Engine: "easysearch"})
	if err != nil {
		t.Fatal(err)
	}
	loaded, err := store.GetCluster(created.ID)
	if err != nil {
		t.Fatal(err)
	}
	if loaded.Engine != "easysearch" || loaded.Distribution != "Easysearch" {
		t.Fatalf("engine metadata did not round-trip: %+v", loaded)
	}
}

func TestOpenMigratesLegacyClusterTable(t *testing.T) {
	path := filepath.Join(t.TempDir(), "legacy.db")
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	_, err = db.Exec(`CREATE TABLE clusters (id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,endpoint TEXT NOT NULL,auth_type TEXT NOT NULL DEFAULT 'none',username TEXT NOT NULL DEFAULT '',password TEXT NOT NULL DEFAULT '',api_key TEXT NOT NULL DEFAULT '',insecure_skip_verify INTEGER NOT NULL DEFAULT 0,version TEXT NOT NULL DEFAULT '',distribution TEXT NOT NULL DEFAULT '',created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP); INSERT INTO clusters(name,endpoint,distribution) VALUES('legacy','http://127.0.0.1:9200','OpenSearch')`)
	if err != nil {
		t.Fatal(err)
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	store, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	loaded, err := store.GetCluster(1)
	if err != nil {
		t.Fatal(err)
	}
	if loaded.Engine != "opensearch" {
		t.Fatalf("legacy engine was not inferred: %+v", loaded)
	}
}

func TestGetClusterReturnsRepositoryNotFound(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	if _, err := s.GetCluster(999); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("want repository.ErrNotFound, got %v", err)
	}
}

func TestDiagnosticRunAndRuleConfigPersistence(t *testing.T) {
	s, err := Open(filepath.Join(t.TempDir(), "diagnostics.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	cluster, err := s.SaveCluster(Cluster{Name: "diagnostics", Endpoint: "http://127.0.0.1:9200"})
	if err != nil {
		t.Fatal(err)
	}
	raw := json.RawMessage(`{"cluster_id":1,"findings":[],"summary":{"critical":1,"warning":2,"info":3}}`)
	run, err := s.SaveDiagnosticRun(domain.DiagnosticRun{ClusterID: cluster.ID, GeneratedAt: time.Now().UTC(), FindingCount: 6, Summary: domain.DiagnosticSummary{Critical: 1, Warning: 2, Info: 3}, Report: raw})
	if err != nil {
		t.Fatal(err)
	}
	rows, err := s.ListDiagnosticRuns(cluster.ID, 20)
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 1 || rows[0].ID != run.ID || rows[0].Summary.Warning != 2 {
		t.Fatalf("unexpected runs: %+v", rows)
	}
	loaded, err := s.GetDiagnosticRun(cluster.ID, run.ID)
	if err != nil || string(loaded.Report) != string(raw) {
		t.Fatalf("run lookup: %+v, %v", loaded, err)
	}
	config := domain.DiagnosticRuleConfig{ClusterID: cluster.ID, Rules: map[string]domain.DiagnosticRuleSetting{"JVM_HEAP_PRESSURE": {Enabled: false, Thresholds: map[string]float64{"warning_percent": 75, "critical_percent": 88}}}}
	if _, err = s.SaveDiagnosticRuleConfig(config); err != nil {
		t.Fatal(err)
	}
	saved, err := s.GetDiagnosticRuleConfig(cluster.ID)
	if err != nil {
		t.Fatal(err)
	}
	setting := saved.Rules["JVM_HEAP_PRESSURE"]
	if setting.Enabled || setting.Thresholds["critical_percent"] != 88 {
		t.Fatalf("unexpected rule config: %+v", saved)
	}
}

func TestPerformanceSamplesAreNotCreatedInSQLite(t *testing.T) {
	store, err := Open(filepath.Join(t.TempDir(), "metadata.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	var count int
	if err = store.DB.QueryRow(`SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='performance_samples'`).Scan(&count); err != nil {
		t.Fatal(err)
	}
	if count != 0 {
		t.Fatal("performance_samples table must not be created in a fresh SQLite database")
	}
}

func TestDiagnosticInterventionPersistence(t *testing.T) {
	store, err := Open(filepath.Join(t.TempDir(), "interventions.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	cluster, err := store.SaveCluster(Cluster{Name: "intervention-test", Endpoint: "http://127.0.0.1:9200"})
	if err != nil {
		t.Fatal(err)
	}
	event := domain.DiagnosticIntervention{ClusterID: cluster.ID, RootCauseID: "root:cpu", OccurredAt: time.Now().UTC(), Title: "Reduce query concurrency", Action: "Reduced client concurrency", Notes: "Operator confirmed", ControlNodeIDs: []string{"node-b", "node-c"}, Confounders: map[string]string{"traffic": "stable", "deployment": "none"}}
	saved, err := store.SaveDiagnosticIntervention(event)
	if err != nil {
		t.Fatal(err)
	}
	rows, err := store.ListDiagnosticInterventions(cluster.ID, "root:cpu")
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 1 || rows[0].ID != saved.ID || rows[0].Action != event.Action {
		t.Fatalf("unexpected interventions: %+v", rows)
	}
	all, err := store.ListDiagnosticInterventions(cluster.ID, "")
	if err != nil || len(all) != 1 {
		t.Fatalf("unfiltered interventions: %+v %v", all, err)
	}
}

func TestDiagnosticRootCauseReviewPersistence(t *testing.T) {
	store, err := Open(filepath.Join(t.TempDir(), "reviews.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	cluster, err := store.SaveCluster(Cluster{Name: "review", Endpoint: "http://127.0.0.1:9200"})
	if err != nil {
		t.Fatal(err)
	}
	review := domain.DiagnosticRootCauseReview{ClusterID: cluster.ID, RootCauseID: "root:cpu", Kind: "node_cpu_pressure", Outcome: "confirmed", PredictedConfidence: 0.82, Notes: "Repeated controlled observation", ReviewedAt: time.Now().UTC()}
	saved, err := store.SaveDiagnosticRootCauseReview(review)
	if err != nil {
		t.Fatal(err)
	}
	rows, err := store.ListDiagnosticRootCauseReviews(cluster.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 1 || rows[0].ID != saved.ID || rows[0].PredictedConfidence != 0.82 || rows[0].Outcome != "confirmed" {
		t.Fatalf("unexpected root-cause reviews: %+v", rows)
	}
}

func TestDiagnosticInterventionSchemaMigratesExistingDatabase(t *testing.T) {
	path := filepath.Join(t.TempDir(), "legacy.db")
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	_, err = db.Exec(`CREATE TABLE diagnostic_interventions (id INTEGER PRIMARY KEY AUTOINCREMENT,cluster_id INTEGER NOT NULL,root_cause_id TEXT NOT NULL,occurred_at DATETIME NOT NULL,title TEXT NOT NULL,action TEXT NOT NULL,notes TEXT NOT NULL DEFAULT '',created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`)
	if err != nil {
		t.Fatal(err)
	}
	if err = db.Close(); err != nil {
		t.Fatal(err)
	}
	store, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	cluster, err := store.SaveCluster(Cluster{Name: "legacy", Endpoint: "http://127.0.0.1:9200"})
	if err != nil {
		t.Fatal(err)
	}
	event, err := store.SaveDiagnosticIntervention(domain.DiagnosticIntervention{ClusterID: cluster.ID, RootCauseID: "root:cpu", OccurredAt: time.Now().UTC(), Title: "Tune", Action: "Adjusted concurrency", ControlNodeIDs: []string{"control-1"}, Confounders: map[string]string{"traffic": "stable"}})
	if err != nil {
		t.Fatal(err)
	}
	rows, err := store.ListDiagnosticInterventions(cluster.ID, "")
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 1 || rows[0].ID != event.ID || len(rows[0].ControlNodeIDs) != 1 || rows[0].Confounders["traffic"] != "stable" {
		t.Fatalf("legacy schema migration did not persist new fields: %+v", rows)
	}
}
