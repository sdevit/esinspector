// Package repository defines persistence ports consumed by application services.
package repository

import (
	"errors"
	"github.com/sdevit/esinspector/internal/domain"
)

var ErrNotFound = errors.New("repository: record not found")

type ClusterRepository interface {
	ListClusters() ([]domain.Cluster, error)
	GetCluster(int64) (domain.Cluster, error)
	SaveCluster(domain.Cluster) (domain.Cluster, error)
	DeleteCluster(int64) error
}
type InspectionRepository interface {
	SaveInspection(domain.Inspection) (domain.Inspection, error)
	ListInspections(int64) ([]domain.Inspection, error)
}
type DevToolsRepository interface {
	SaveDevtoolsEntry(domain.DevtoolsEntry) (domain.DevtoolsEntry, error)
	ListDevtoolsHistory(int64) ([]domain.DevtoolsEntry, error)
	SaveOperationAudit(domain.OperationAudit) (domain.OperationAudit, error)
	ListOperationAudit(int64) ([]domain.OperationAudit, error)
}
type Repository interface {
	ClusterRepository
	InspectionRepository
	DevToolsRepository
}
