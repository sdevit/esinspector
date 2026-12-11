package sqlite

import (
	"encoding/json"
	"errors"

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
