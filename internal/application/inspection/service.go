// Package inspection implements inspection history and diagnostic analysis use cases.
package inspection

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"strings"
	"sync"
	"time"

	performanceapp "github.com/sdevit/esinspector/internal/application/performance"
	clusterclient "github.com/sdevit/esinspector/internal/cluster"
	"github.com/sdevit/esinspector/internal/diagnostics"
	"github.com/sdevit/esinspector/internal/domain"
	legacyinspection "github.com/sdevit/esinspector/internal/inspection"
	"github.com/sdevit/esinspector/internal/repository"
)

type Service struct {
	clusters           repository.ClusterRepository
	records            repository.InspectionRepository
	engine             *diagnostics.Engine
	diagnosticRecords  repository.DiagnosticsRepository
	performanceRecords repository.PerformanceRepository
}

func New(clusters repository.ClusterRepository, records repository.InspectionRepository, diagnosticRecords repository.DiagnosticsRepository, performanceRecords ...repository.PerformanceRepository) *Service {
	service := &Service{clusters: clusters, records: records, engine: diagnostics.Default(), diagnosticRecords: diagnosticRecords}
	if len(performanceRecords) > 0 {
		service.performanceRecords = performanceRecords[0]
	}
	return service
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
	if s.diagnosticRecords == nil {
		return domain.DiagnosticReport{}, fmt.Errorf("diagnostic history persistence is unavailable")
	}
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
	config := domain.DiagnosticRuleConfig{ClusterID: id, Rules: map[string]domain.DiagnosticRuleSetting{}}
	if s.diagnosticRecords != nil {
		stored, configErr := s.diagnosticRecords.GetDiagnosticRuleConfig(id)
		if configErr != nil {
			return domain.DiagnosticReport{}, configErr
		}
		config = stored
	}
	diagnosticOverview := diagnostics.ClusterMetrics{Status: o.Status, UnassignedShards: o.UnassignedShards, HeapPercent: o.HeapPercent, ThreadPoolQueue: o.ThreadPoolQueue, ThreadPoolActive: o.ThreadPoolActive, ThreadPoolRejected: o.ThreadPoolRejected}
	report := s.engine.WithConfig(config).Evaluate(diagnostics.Snapshot{ClusterID: id, CapturedAt: captured, Overview: diagnosticOverview, OverviewObservedAt: overviewAt, Indices: diagnosticIndices, IndicesObservedAt: indicesAt, Explorer: diagnosticExplorer, ExplorerObservedAt: explorerAt, InspectionHistory: history, CollectionIssues: collectionIssues})
	// Correlate recent persisted performance telemetry into the same diagnostic
	// report. No samples means no performance claim; current cumulative counters
	// are never misrepresented as rates.
	if s.performanceRecords != nil {
		performanceReport, performanceErr := performanceapp.New(s.clusters, s.performanceRecords).Query(id, "5m")
		if performanceErr != nil {
			report.CollectionIssues = append(report.CollectionIssues, domain.DiagnosticCollectionIssue{Source: "performance history", Message: performanceErr.Error(), ObservedAt: time.Now().UTC()})
		} else {
			for _, item := range performanceReport.Findings {
				if setting, ok := config.Rules[item.Code]; ok && !setting.Enabled {
					continue
				}
				report.Findings = append(report.Findings, domain.DiagnosticFinding{ID: item.Code + ":" + item.NodeID, Code: item.Code, Category: "performance", Severity: item.Severity, Title: item.Code, Summary: item.Summary, RootCause: "Recent node-level time-series telemetry indicates elevated resource pressure.", Recommendation: item.Recommendation, Confidence: "medium", Evidence: []domain.DiagnosticEvidence{{Source: "performance_samples", ObservedAt: item.ObservedAt, Values: map[string]any{"node_id": item.NodeID, "node_name": item.NodeName, "summary": item.Summary}}}})
			}
			report.Summary = domain.DiagnosticSummary{}
			for _, item := range report.Findings {
				switch item.Severity {
				case domain.DiagnosticCritical:
					report.Summary.Critical++
				case domain.DiagnosticWarning:
					report.Summary.Warning++
				case domain.DiagnosticInfo:
					report.Summary.Info++
				}
			}
		}
	}

	if s.diagnosticRecords != nil {
		raw, marshalErr := json.Marshal(report)
		if marshalErr != nil {
			return domain.DiagnosticReport{}, marshalErr
		}
		_, saveErr := s.diagnosticRecords.SaveDiagnosticRun(domain.DiagnosticRun{ClusterID: id, GeneratedAt: report.GeneratedAt, FindingCount: len(report.Findings), Summary: report.Summary, Report: raw})
		if saveErr != nil {
			return domain.DiagnosticReport{}, saveErr
		}
	}
	return report, nil
}

func (s *Service) DiagnosticHistory(id int64, limit int) ([]domain.DiagnosticRun, error) {
	if s.diagnosticRecords == nil {
		return nil, fmt.Errorf("diagnostic history persistence is unavailable")
	}
	return s.diagnosticRecords.ListDiagnosticRuns(id, limit)
}
func (s *Service) DiagnosticRun(id, runID int64) (domain.DiagnosticRun, error) {
	if s.diagnosticRecords == nil {
		return domain.DiagnosticRun{}, fmt.Errorf("diagnostic history persistence is unavailable")
	}
	return s.diagnosticRecords.GetDiagnosticRun(id, runID)
}
func (s *Service) DiagnosticRules(id int64) (domain.DiagnosticRuleConfig, error) {
	if s.diagnosticRecords == nil {
		return domain.DiagnosticRuleConfig{}, fmt.Errorf("diagnostic rule persistence is unavailable")
	}
	return s.diagnosticRecords.GetDiagnosticRuleConfig(id)
}
func (s *Service) SaveDiagnosticRules(id int64, config domain.DiagnosticRuleConfig) (domain.DiagnosticRuleConfig, error) {
	if s.diagnosticRecords == nil {
		return domain.DiagnosticRuleConfig{}, fmt.Errorf("diagnostic rule persistence is unavailable")
	}
	allowed := map[string]map[string]bool{
		"CLUSTER_HEALTH_RED": {}, "CLUSTER_HEALTH_YELLOW": {}, "SHARDS_UNASSIGNED": {},
		"JVM_HEAP_PRESSURE":      {"warning_percent": true, "critical_percent": true},
		"THREAD_POOL_REJECTIONS": {}, "SHARD_PLACEMENT_SKEW": {}, "INDEX_WITHOUT_REPLICAS": {},
		"PERFORMANCE_NODE_CPU_HIGH": {}, "PERFORMANCE_NODE_CPU_ELEVATED": {}, "PERFORMANCE_JVM_HEAP_HIGH": {}, "PERFORMANCE_THREAD_POOL_CONGESTION": {}, "PERFORMANCE_GC_PRESSURE": {},
		"INSPECTION_HISTORY_CONTEXT": {},
		"INDEX_DELETED_DOCS_HIGH":    {"minimum_deleted_docs": true, "ratio": true},
		"INDEX_PRIMARY_SHARD_LARGE":  {"warning_bytes": true}, "INDEX_PRIMARY_SHARD_SMALL": {},
	}
	for code, setting := range config.Rules {
		thresholds, ok := allowed[code]
		if !ok {
			return domain.DiagnosticRuleConfig{}, fmt.Errorf("unknown diagnostic rule %q", code)
		}
		for key, value := range setting.Thresholds {
			if !thresholds[key] || value <= 0 || math.IsNaN(value) || math.IsInf(value, 0) || value > float64(1<<60) {
				return domain.DiagnosticRuleConfig{}, fmt.Errorf("invalid threshold %s for rule %s", key, code)
			}
		}
		if code == "JVM_HEAP_PRESSURE" {
			warning, critical := setting.Thresholds["warning_percent"], setting.Thresholds["critical_percent"]
			if warning == 0 {
				warning = 80
			}
			if critical == 0 {
				critical = 90
			}
			if warning >= 100 || critical > 100 || critical <= warning {
				return domain.DiagnosticRuleConfig{}, fmt.Errorf("JVM critical_percent must exceed warning_percent and both must be below or equal to 100")
			}
		}
		if code == "INDEX_DELETED_DOCS_HIGH" && setting.Thresholds["ratio"] > 1 {
			return domain.DiagnosticRuleConfig{}, fmt.Errorf("ratio must not exceed 1")
		}
	}
	config.ClusterID = id
	return s.diagnosticRecords.SaveDiagnosticRuleConfig(config)
}
