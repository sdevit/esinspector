package application

import (
	"testing"

	"github.com/sdevit/esinspector/internal/store"
)

type emptyRepository struct{}

func (emptyRepository) ListClusters() ([]store.Cluster, error)                      { return nil, nil }
func (emptyRepository) GetCluster(int64) (store.Cluster, error)                     { return store.Cluster{}, nil }
func (emptyRepository) SaveCluster(c store.Cluster) (store.Cluster, error)          { return c, nil }
func (emptyRepository) DeleteCluster(int64) error                                   { return nil }
func (emptyRepository) SaveInspection(i store.Inspection) (store.Inspection, error) { return i, nil }
func (emptyRepository) ListInspections(int64) ([]store.Inspection, error)           { return nil, nil }
func (emptyRepository) SaveDevtoolsEntry(e store.DevtoolsEntry) (store.DevtoolsEntry, error) {
	return e, nil
}
func (emptyRepository) ListDevtoolsHistory(int64) ([]store.DevtoolsEntry, error) { return nil, nil }
func (emptyRepository) SaveOperationAudit(e store.OperationAudit) (store.OperationAudit, error) {
	return e, nil
}
func (emptyRepository) ListOperationAudit(int64) ([]store.OperationAudit, error) { return nil, nil }

func TestCreateClusterValidatesBeforeNetworkOrPersistence(t *testing.T) {
	svc := New(emptyRepository{})
	if _, err := svc.CreateCluster(store.Cluster{Endpoint: "http://127.0.0.1:9200"}); err == nil || err.Error() != "name is required" {
		t.Fatalf("expected name validation error, got %v", err)
	}
}
