// Package cluster implements cluster management and cluster data use cases.
package cluster

import (
	"context"
	"errors"
	"strings"
	"time"

	clusterclient "github.com/sdevit/esinspector/internal/cluster"
	"github.com/sdevit/esinspector/internal/domain"
	"github.com/sdevit/esinspector/internal/repository"
)

type Service struct{ clusters repository.ClusterRepository }

func New(clusters repository.ClusterRepository) *Service { return &Service{clusters: clusters} }
func (s *Service) List() ([]domain.Cluster, error)       { return s.clusters.ListClusters() }
func (s *Service) Get(id int64) (domain.Cluster, error)  { return s.clusters.GetCluster(id) }
func (s *Service) Delete(id int64) error                 { return s.clusters.DeleteCluster(id) }
func (s *Service) Test(c domain.Cluster) (map[string]any, error) {
	cl, err := clusterclient.New(c)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	return cl.Test(ctx)
}
func (s *Service) Create(c domain.Cluster) (domain.Cluster, error) {
	if strings.TrimSpace(c.Name) == "" {
		return c, errors.New("name is required")
	}
	if _, err := clusterclient.New(c); err != nil {
		return c, err
	}
	meta, err := s.Test(c)
	if err != nil {
		return c, err
	}
	c.Version, _ = meta["version"].(string)
	c.Distribution, _ = meta["distribution"].(string)
	return s.clusters.SaveCluster(c)
}
func (s *Service) Client(id int64) (*clusterclient.Client, error) {
	c, err := s.clusters.GetCluster(id)
	if err != nil {
		return nil, err
	}
	return clusterclient.New(c)
}
func (s *Service) Overview(ctx context.Context, id int64) (clusterclient.Overview, error) {
	cl, err := s.Client(id)
	if err != nil {
		return clusterclient.Overview{}, err
	}
	return cl.Overview(ctx)
}
func (s *Service) Indices(ctx context.Context, id int64) ([]clusterclient.Index, error) {
	cl, err := s.Client(id)
	if err != nil {
		return nil, err
	}
	return cl.Indices(ctx)
}
func (s *Service) IndexDetail(ctx context.Context, id int64, name string) (clusterclient.IndexDetail, error) {
	cl, err := s.Client(id)
	if err != nil {
		return clusterclient.IndexDetail{}, err
	}
	return cl.IndexDetail(ctx, name)
}
func (s *Service) Explorer(ctx context.Context, id int64) (clusterclient.Explorer, error) {
	cl, err := s.Client(id)
	if err != nil {
		return clusterclient.Explorer{}, err
	}
	return cl.Explorer(ctx)
}
func (s *Service) Nodes(ctx context.Context, id int64) ([]clusterclient.Node, error) {
	cl, err := s.Client(id)
	if err != nil {
		return nil, err
	}
	return cl.Nodes(ctx)
}
