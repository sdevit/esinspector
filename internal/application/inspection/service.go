// Package inspection implements inspection history and diagnostic analysis use cases.
package inspection

import (
	"context"
	"encoding/json"
	"fmt"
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
	diagnosticSnapshot := diagnostics.Snapshot{ClusterID: id, CapturedAt: captured, Overview: diagnosticOverview, OverviewObservedAt: overviewAt, Indices: diagnosticIndices, IndicesObservedAt: indicesAt, Explorer: diagnosticExplorer, ExplorerObservedAt: explorerAt, InspectionHistory: history, CollectionIssues: collectionIssues}
	diagnosticSnapshot.Collection = append(diagnosticSnapshot.Collection, diagnostics.CollectionState{Source: "_cluster/health", Status: diagnostics.EvidenceObserved, ObservedAt: overviewAt})
	if indicesErr != nil {
		diagnosticSnapshot.Collection = append(diagnosticSnapshot.Collection, diagnostics.CollectionState{Source: "_cat/indices", Status: diagnostics.EvidenceFailed, Message: indicesErr.Error(), ObservedAt: indicesAt})
	} else {
		diagnosticSnapshot.Collection = append(diagnosticSnapshot.Collection, diagnostics.CollectionState{Source: "_cat/indices", Status: diagnostics.EvidenceObserved, ObservedAt: indicesAt})
	}
	if explorerErr != nil {
		diagnosticSnapshot.Collection = append(diagnosticSnapshot.Collection, diagnostics.CollectionState{Source: "cluster explorer", Status: diagnostics.EvidenceFailed, Message: explorerErr.Error(), ObservedAt: explorerAt})
	} else {
		diagnosticSnapshot.Collection = append(diagnosticSnapshot.Collection, diagnostics.CollectionState{Source: "cluster explorer", Status: diagnostics.EvidenceObserved, ObservedAt: explorerAt})
	}
	report := s.engine.WithConfig(config).Evaluate(diagnosticSnapshot)
	// Correlate recent persisted performance telemetry into the same diagnostic
	// report. No samples means no performance claim; current cumulative counters
	// are never misrepresented as rates.
	if s.performanceRecords != nil {
		performanceReport, performanceErr := performanceapp.New(s.clusters, s.performanceRecords).Query(id, "5m")
		if performanceErr != nil {
			report.CollectionIssues = append(report.CollectionIssues, domain.DiagnosticCollectionIssue{Source: "performance history", Message: performanceErr.Error(), ObservedAt: time.Now().UTC()})
			diagnosticSnapshot.Collection = append(diagnosticSnapshot.Collection, diagnostics.CollectionState{Source: "performance_samples", Status: diagnostics.EvidenceFailed, Message: performanceErr.Error(), ObservedAt: time.Now().UTC()})
		} else {
			if len(performanceReport.Trends) == 0 {
				diagnosticSnapshot.Collection = append(diagnosticSnapshot.Collection, diagnostics.CollectionState{Source: "performance_samples", Status: diagnostics.EvidenceMissing, Message: "no performance samples in the selected time window", ObservedAt: performanceReport.GeneratedAt})
			} else {
				diagnosticSnapshot.Collection = append(diagnosticSnapshot.Collection, diagnostics.CollectionState{Source: "performance_samples", Status: diagnostics.EvidenceObserved, ObservedAt: performanceReport.GeneratedAt})
			}
			for _, trend := range performanceReport.Trends {
				for _, sample := range trend.Samples {
					diagnosticSnapshot.Performance = append(diagnosticSnapshot.Performance, diagnostics.PerformanceMetrics{NodeID: sample.NodeID, NodeName: sample.NodeName, ObservedAt: sample.ObservedAt, CPUPercent: sample.CPUPercent, HeapPercent: sample.HeapUsedPercent, Queue: sumMetricMap(sample.ThreadPoolQueue)})
				}
			}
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
	} else {
		diagnosticSnapshot.Collection = append(diagnosticSnapshot.Collection, diagnostics.CollectionState{Source: "performance_samples", Status: diagnostics.EvidenceMissing, Message: "performance sample storage is not configured", ObservedAt: time.Now().UTC()})
	}
	report.EvidenceGraph = diagnostics.BuildEvidenceGraph(diagnosticSnapshot, diagnostics.DefaultCorrelationOptions())
	diagnostics.LinkFindingsToEvidence(&report)
	diagnostics.AnalyzeRootCauses(&report)

	var previousRuns []domain.DiagnosticRun
	var interventions []domain.DiagnosticIntervention
	var historicalSamples []domain.PerformanceSample
	if s.diagnosticRecords != nil {
		var historyErr error
		previousRuns, historyErr = s.diagnosticRecords.ListDiagnosticRuns(id, 50)
		if historyErr != nil {
			report.CollectionIssues = append(report.CollectionIssues, domain.DiagnosticCollectionIssue{Source: "diagnostic history", Message: historyErr.Error(), ObservedAt: time.Now().UTC()})
		}
		var interventionErr error
		interventions, interventionErr = s.diagnosticRecords.ListDiagnosticInterventions(id, "")
		if interventionErr != nil {
			report.CollectionIssues = append(report.CollectionIssues, domain.DiagnosticCollectionIssue{Source: "diagnostic interventions", Message: interventionErr.Error(), ObservedAt: time.Now().UTC()})
		}
	}
	if s.performanceRecords != nil {
		var sampleErr error
		historicalSamples, sampleErr = s.performanceRecords.ListPerformanceSamples(id, time.Now().UTC().Add(-time.Hour))
		if sampleErr != nil {
			report.CollectionIssues = append(report.CollectionIssues, domain.DiagnosticCollectionIssue{Source: "performance validation samples", Message: sampleErr.Error(), ObservedAt: time.Now().UTC()})
		}
	}
	diagnostics.ValidateRootCauses(&report, previousRuns, historicalSamples, interventions)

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

func (s *Service) DiagnosticInterventions(id int64, rootCauseID string) ([]domain.DiagnosticIntervention, error) {
	if s.diagnosticRecords == nil {
		return nil, fmt.Errorf("diagnostic intervention persistence is unavailable")
	}
	return s.diagnosticRecords.ListDiagnosticInterventions(id, rootCauseID)
}

func (s *Service) RecordDiagnosticIntervention(id int64, event domain.DiagnosticIntervention) (domain.DiagnosticIntervention, error) {
	if s.diagnosticRecords == nil {
		return event, fmt.Errorf("diagnostic intervention persistence is unavailable")
	}
	event.RootCauseID = strings.TrimSpace(event.RootCauseID)
	event.Title = strings.TrimSpace(event.Title)
	event.Action = strings.TrimSpace(event.Action)
	event.Notes = strings.TrimSpace(event.Notes)
	if event.RootCauseID == "" || event.Title == "" || event.Action == "" || event.OccurredAt.IsZero() {
		return event, fmt.Errorf("root_cause_id, title, action and occurred_at are required")
	}
	if len(event.Title) > 256 || len(event.Action) > 4096 || len(event.Notes) > 4096 {
		return event, fmt.Errorf("intervention title, action or notes exceed the allowed length")
	}
	if event.OccurredAt.After(time.Now().UTC().Add(time.Minute)) {
		return event, fmt.Errorf("intervention occurred_at cannot be in the future")
	}
	runs, err := s.diagnosticRecords.ListDiagnosticRuns(id, 50)
	if err != nil {
		return event, err
	}
	known := false
	for _, run := range runs {
		var report domain.DiagnosticReport
		if json.Unmarshal(run.Report, &report) == nil {
			for _, root := range report.RootCauses {
				if root.ID == event.RootCauseID {
					known = true
					break
				}
			}
		}
		if known {
			break
		}
	}
	if !known {
		return event, fmt.Errorf("root cause %q was not found in recent diagnostic history", event.RootCauseID)
	}
	event.ClusterID = id
	return s.diagnosticRecords.SaveDiagnosticIntervention(event)
}
func (s *Service) DiagnosticRuleCatalog() []diagnostics.RuleDefinition {
	return diagnostics.RuleCatalog()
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
	if err := diagnostics.ValidateRuleConfig(config); err != nil {
		return domain.DiagnosticRuleConfig{}, err
	}
	config.ClusterID = id
	return s.diagnosticRecords.SaveDiagnosticRuleConfig(config)
}

func sumMetricMap(values map[string]int64) int64 {
	var total int64
	for _, value := range values {
		total += value
	}
	return total
}
