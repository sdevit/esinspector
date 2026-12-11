package application

import (
	"testing"

	"github.com/sdevit/esinspector/internal/domain"
)

type emptyRepository struct{}

func (emptyRepository) ListClusters() ([]domain.Cluster, error)                       { return nil, nil }
func (emptyRepository) GetCluster(int64) (domain.Cluster, error)                      { return domain.Cluster{}, nil }
func (emptyRepository) SaveCluster(c domain.Cluster) (domain.Cluster, error)          { return c, nil }
func (emptyRepository) DeleteCluster(int64) error                                     { return nil }
func (emptyRepository) SaveInspection(i domain.Inspection) (domain.Inspection, error) { return i, nil }
func (emptyRepository) ListInspections(int64) ([]domain.Inspection, error)            { return nil, nil }
func (emptyRepository) SaveDevtoolsEntry(e domain.DevtoolsEntry) (domain.DevtoolsEntry, error) {
	return e, nil
}
func (emptyRepository) ListDevtoolsHistory(int64) ([]domain.DevtoolsEntry, error) { return nil, nil }
func (emptyRepository) SaveOperationAudit(e domain.OperationAudit) (domain.OperationAudit, error) {
	return e, nil
}
func (emptyRepository) ListOperationAudit(int64) ([]domain.OperationAudit, error) { return nil, nil }

func TestCreateClusterValidatesBeforeNetworkOrPersistence(t *testing.T) {
	svc := New(emptyRepository{}, emptyRepository{})
	if _, err := svc.CreateCluster(domain.Cluster{Endpoint: "http://127.0.0.1:9200"}); err == nil || err.Error() != "name is required" {
		t.Fatalf("expected name validation error, got %v", err)
	}
}
