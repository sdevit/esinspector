package sqlite

import (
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
	if got.Name != "local" {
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
	event := domain.DiagnosticIntervention{ClusterID: cluster.ID, RootCauseID: "root:cpu", OccurredAt: time.Now().UTC(), Title: "Reduce query concurrency", Action: "Reduced client concurrency", Notes: "Operator confirmed"}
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
