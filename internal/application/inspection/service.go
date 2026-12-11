// Package inspection implements inspection history and diagnostic analysis use cases.
package inspection

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"sync"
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
	collectionIssues := make([]domain.DiagnosticCollectionIssue, 0, 4)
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
		diagnosticExplorer.Shards = append(diagnosticExplorer.Shards, diagnostics.ShardMetrics{Index: shard.Index, Shard: shard.Shard, State: shard.State, Primary: shard.Primary, Node: shard.Node, UnassignedReason: shard.UnassignedReason})
	}
	// Explain a bounded sample in parallel: allocation explain is a per-shard
	// request, so avoid serial latency and unbounded fan-out on large clusters.
	type explainResult struct {
		index int
		data  map[string]any
		err   error
		shard clusterclient.Shard
	}
	results := make(chan explainResult, 20)
	semaphore := make(chan struct{}, 4)
	var explainWG sync.WaitGroup
	explainCount := 0
	for i, shard := range explorer.Shards {
		if !strings.EqualFold(shard.State, "UNASSIGNED") || explainCount >= 20 {
			continue
		}
		explainCount++
		explainWG.Add(1)
		go func(index int, item clusterclient.Shard) {
			defer explainWG.Done()
			select {
			case semaphore <- struct{}{}:
			case <-ctx.Done():
				results <- explainResult{index: index, err: ctx.Err(), shard: item}
				return
			}
			defer func() { <-semaphore }()
			number := 0
			_, _ = fmt.Sscanf(item.Shard, "%d", &number)
			explain, explainErr := cl.AllocationExplain(ctx, item.Index, number, strings.EqualFold(item.Primary, "p"))
			if explainErr != nil {
				results <- explainResult{index: index, err: explainErr, shard: item}
				return
			}
			raw, _ := json.Marshal(explain)
			var values map[string]any
			_ = json.Unmarshal(raw, &values)
			results <- explainResult{index: index, data: values, shard: item}
		}(i, shard)
	}
	explainWG.Wait()
	close(results)
	for result := range results {
		if result.err != nil {
			collectionIssues = append(collectionIssues, domain.DiagnosticCollectionIssue{Source: "_cluster/allocation/explain " + result.shard.Index + "/" + result.shard.Shard, Message: result.err.Error(), ObservedAt: time.Now().UTC()})
			continue
		}
		diagnosticExplorer.Shards[result.index].AllocationExplain = result.data
	}
	diagnosticOverview := diagnostics.ClusterMetrics{Status: o.Status, UnassignedShards: o.UnassignedShards, HeapPercent: o.HeapPercent, ThreadPoolQueue: o.ThreadPoolQueue, ThreadPoolActive: o.ThreadPoolActive, ThreadPoolRejected: o.ThreadPoolRejected}
	return s.engine.Evaluate(diagnostics.Snapshot{ClusterID: id, CapturedAt: captured, Overview: diagnosticOverview, OverviewObservedAt: overviewAt, Indices: diagnosticIndices, IndicesObservedAt: indicesAt, Explorer: diagnosticExplorer, ExplorerObservedAt: explorerAt, InspectionHistory: history, CollectionIssues: collectionIssues}), nil
}
