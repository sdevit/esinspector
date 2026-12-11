// Package application contains use cases and coordinates domain and persistence ports.
package application

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"github.com/sdevit/esinspector/internal/cluster"
	"github.com/sdevit/esinspector/internal/inspection"
	"github.com/sdevit/esinspector/internal/repository"
	"github.com/sdevit/esinspector/internal/store"
)

type Service struct{ repo repository.Repository }

func New(repo repository.Repository) *Service                 { return &Service{repo: repo} }
func (s *Service) ListClusters() ([]store.Cluster, error)     { return s.repo.ListClusters() }
func (s *Service) GetCluster(id int64) (store.Cluster, error) { return s.repo.GetCluster(id) }
func (s *Service) DeleteCluster(id int64) error               { return s.repo.DeleteCluster(id) }
func (s *Service) TestCluster(c store.Cluster) (map[string]any, error) {
	cl, err := cluster.New(c)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	return cl.Test(ctx)
}
func (s *Service) CreateCluster(c store.Cluster) (store.Cluster, error) {
	if strings.TrimSpace(c.Name) == "" {
		return c, errors.New("name is required")
	}
	if _, err := cluster.New(c); err != nil {
		return c, err
	}
	meta, err := s.TestCluster(c)
	if err != nil {
		return c, err
	}
	c.Version, _ = meta["version"].(string)
	c.Distribution, _ = meta["distribution"].(string)
	return s.repo.SaveCluster(c)
}
func (s *Service) ClusterClient(id int64) (*cluster.Client, error) {
	c, err := s.repo.GetCluster(id)
	if err != nil {
		return nil, err
	}
	return cluster.New(c)
}
func (s *Service) Overview(ctx context.Context, id int64) (cluster.Overview, error) {
	cl, err := s.ClusterClient(id)
	if err != nil {
		return cluster.Overview{}, err
	}
	return cl.Overview(ctx)
}
func (s *Service) Indices(ctx context.Context, id int64) ([]cluster.Index, error) {
	cl, err := s.ClusterClient(id)
	if err != nil {
		return nil, err
	}
	return cl.Indices(ctx)
}
func (s *Service) IndexDetail(ctx context.Context, id int64, name string) (cluster.IndexDetail, error) {
	cl, err := s.ClusterClient(id)
	if err != nil {
		return cluster.IndexDetail{}, err
	}
	return cl.IndexDetail(ctx, name)
}
func (s *Service) Explorer(ctx context.Context, id int64) (cluster.Explorer, error) {
	cl, err := s.ClusterClient(id)
	if err != nil {
		return cluster.Explorer{}, err
	}
	return cl.Explorer(ctx)
}
func (s *Service) Nodes(ctx context.Context, id int64) ([]cluster.Node, error) {
	cl, err := s.ClusterClient(id)
	if err != nil {
		return nil, err
	}
	return cl.Nodes(ctx)
}
func (s *Service) ListInspections(id int64) ([]store.Inspection, error) {
	return s.repo.ListInspections(id)
}
func (s *Service) RunInspection(ctx context.Context, id int64) (map[string]any, error) {
	cl, err := s.ClusterClient(id)
	if err != nil {
		return nil, err
	}
	o, err := cl.Overview(ctx)
	if err != nil {
		return nil, err
	}
	indices, err := cl.Indices(ctx)
	if err != nil {
		return nil, err
	}
	findings := inspection.Default().Run(inspection.Snapshot{Overview: o, Indices: indices})
	raw, _ := json.Marshal(findings)
	saved, err := s.repo.SaveInspection(store.Inspection{ClusterID: id, Status: "completed", FindingCount: len(findings), Findings: raw})
	if err != nil {
		return nil, err
	}
	return map[string]any{"id": saved.ID, "status": "completed", "finding_count": len(findings), "findings": findings}, nil
}
func (s *Service) Repository() repository.Repository { return s.repo }

// The SQLite adapter is the production implementation of the repository port.
var _ repository.Repository = (*store.Store)(nil)
