// Package repository defines persistence ports consumed by application services.
package repository

import "github.com/sdevit/esinspector/internal/store"

// Repository is the persistence boundary for cluster configuration and operational history.
type Repository interface {
	ListClusters() ([]store.Cluster, error)
	GetCluster(int64) (store.Cluster, error)
	SaveCluster(store.Cluster) (store.Cluster, error)
	DeleteCluster(int64) error
	SaveInspection(store.Inspection) (store.Inspection, error)
	ListInspections(int64) ([]store.Inspection, error)
	SaveDevtoolsEntry(store.DevtoolsEntry) (store.DevtoolsEntry, error)
	ListDevtoolsHistory(int64) ([]store.DevtoolsEntry, error)
	SaveOperationAudit(store.OperationAudit) (store.OperationAudit, error)
	ListOperationAudit(int64) ([]store.OperationAudit, error)
}
