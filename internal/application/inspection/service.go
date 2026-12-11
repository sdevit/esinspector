// Package inspection implements inspection history and diagnostic analysis use cases.
package inspection

import (
	"context"
	"encoding/json"
	"time"

	clusterclient "github.com/sdevit/esinspector/internal/cluster"
	"github.com/sdevit/esinspector/internal/diagnostics"
	"github.com/sdevit/esinspector/internal/domain"
	legacyinspection "github.com/sdevit/esinspector/internal/inspection"
	"github.com/sdevit/esinspector/internal/repository"
)

type Service struct {
	clusters repository.ClusterRepository
	records  repository.InspectionRepository
	engine   *diagnostics.Engine
}

func New(clusters repository.ClusterRepository, records repository.InspectionRepository) *Service {
	return &Service{clusters: clusters, records: records, engine: diagnostics.Default()}
}
func (s *Service) List(id int64) ([]domain.Inspection, error) { return s.records.ListInspections(id) }
func (s *Service) client(id int64) (*clusterclient.Client, error) {
	c, err := s.clusters.GetCluster(id)
	if err != nil {
		return nil, err
	}
	return clusterclient.New(c)
}
func (s *Service) Run(ctx context.Context, id int64) (map[string]any, error) {
	cl, err := s.client(id)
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
	findings := legacyinspection.Default().Run(legacyinspection.Snapshot{Overview: o, Indices: indices})
	raw, _ := json.Marshal(findings)
	saved, err := s.records.SaveInspection(domain.Inspection{ClusterID: id, Status: "completed", FindingCount: len(findings), Findings: raw})
	if err != nil {
		return nil, err
	}
	return map[string]any{"id": saved.ID, "status": "completed", "finding_count": len(findings), "findings": findings}, nil
}
func (s *Service) RunDiagnostics(ctx context.Context, id int64) (domain.DiagnosticReport, error) {
	cl, err := s.client(id)
	if err != nil {
		return domain.DiagnosticReport{}, err
	}
	captured := time.Now().UTC()
	o, err := cl.Overview(ctx)
	if err != nil {
		return domain.DiagnosticReport{}, err
	}
	overviewAt := time.Now().UTC()
	indices, indicesErr := cl.Indices(ctx)
	indicesAt := time.Now().UTC()
	explorer, explorerErr := cl.Explorer(ctx)
	explorerAt := time.Now().UTC()
	collectionIssues := make([]domain.DiagnosticCollectionIssue, 0, 2)
	if indicesErr != nil {
		collectionIssues = append(collectionIssues, domain.DiagnosticCollectionIssue{Source: "_cat/indices", Message: indicesErr.Error(), ObservedAt: indicesAt})
	}
	if explorerErr != nil {
		collectionIssues = append(collectionIssues, domain.DiagnosticCollectionIssue{Source: "cluster explorer", Message: explorerErr.Error(), ObservedAt: explorerAt})
	}
	history, historyErr := s.records.ListInspections(id)
	if historyErr != nil {
		return domain.DiagnosticReport{}, historyErr
	}
	diagnosticIndices := make([]diagnostics.IndexMetrics, 0, len(indices))
	for _, idx := range indices {
		diagnosticIndices = append(diagnosticIndices, diagnostics.IndexMetrics{Name: idx.Name, Status: idx.Status, Primaries: idx.Primaries, Replicas: idx.Replicas, Docs: idx.Docs, DeletedDocs: idx.DeletedDocs, PrimaryStoreBytes: idx.PrimaryStoreBytes})
	}
	diagnosticExplorer := diagnostics.ExplorerMetrics{Nodes: make([]diagnostics.NodeMetrics, 0, len(explorer.Nodes)), Shards: make([]diagnostics.ShardMetrics, 0, len(explorer.Shards))}
	for _, node := range explorer.Nodes {
		diagnosticExplorer.Nodes = append(diagnosticExplorer.Nodes, diagnostics.NodeMetrics{Name: node.Name, HeapPercent: node.HeapPercent, ThreadPoolQueue: node.ThreadPoolQueue, ThreadPoolActive: node.ThreadPoolActive, ThreadPoolRejected: node.ThreadPoolRejected})
	}
	for _, shard := range explorer.Shards {
		diagnosticExplorer.Shards = append(diagnosticExplorer.Shards, diagnostics.ShardMetrics{State: shard.State, Primary: shard.Primary, Node: shard.Node, UnassignedReason: shard.UnassignedReason})
	}
	diagnosticOverview := diagnostics.ClusterMetrics{Status: o.Status, UnassignedShards: o.UnassignedShards, HeapPercent: o.HeapPercent, ThreadPoolQueue: o.ThreadPoolQueue, ThreadPoolActive: o.ThreadPoolActive, ThreadPoolRejected: o.ThreadPoolRejected}
	return s.engine.Evaluate(diagnostics.Snapshot{ClusterID: id, CapturedAt: captured, Overview: diagnosticOverview, OverviewObservedAt: overviewAt, Indices: diagnosticIndices, IndicesObservedAt: indicesAt, Explorer: diagnosticExplorer, ExplorerObservedAt: explorerAt, InspectionHistory: history, CollectionIssues: collectionIssues}), nil
}
