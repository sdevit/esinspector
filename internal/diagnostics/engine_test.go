package diagnostics

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/sdevit/esinspector/internal/domain"
)

func TestEngineCorrelatesSignalsAndBuildsSummary(t *testing.T) {
	now := time.Date(2026, 12, 11, 0, 0, 0, 0, time.UTC)
	s := Snapshot{
		ClusterID: 7, CapturedAt: now, OverviewObservedAt: now.Add(-time.Second), IndicesObservedAt: now.Add(-2 * time.Second), ExplorerObservedAt: now.Add(-3 * time.Second),
		Overview: ClusterMetrics{Status: "red", UnassignedShards: 2, HeapPercent: 85, ThreadPoolRejected: 9, ThreadPoolQueue: 4},
		Indices:  []IndexMetrics{{Name: "events", Status: "open", Primaries: 2, Replicas: 0, Docs: 800000, DeletedDocs: 300000, PrimaryStoreBytes: 120 << 30}},
		Explorer: ExplorerMetrics{Nodes: []NodeMetrics{{Name: "data-a", HeapPercent: 94}}, Shards: []ShardMetrics{{State: "UNASSIGNED", Primary: "p", UnassignedReason: "NODE_LEFT"}}},
	}
	report := Default().Evaluate(s)
	if report.ClusterID != 7 || report.GeneratedAt.IsZero() || report.GeneratedAt.Before(now) {
		t.Fatalf("unexpected report metadata: %+v", report)
	}
	if report.Summary.Critical != 3 || report.Summary.Warning < 1 || report.Summary.Info < 1 {
		t.Fatalf("unexpected severity summary: %+v", report.Summary)
	}
	codes := map[string]domain.DiagnosticFinding{}
	for _, f := range report.Findings {
		codes[f.Code] = f
	}
	for _, code := range []string{"CLUSTER_HEALTH_RED", "SHARDS_UNASSIGNED", "JVM_HEAP_PRESSURE", "THREAD_POOL_REJECTIONS", "INDEX_WITHOUT_REPLICAS", "INDEX_DELETED_DOCS_HIGH", "INDEX_PRIMARY_SHARD_LARGE"} {
		if _, ok := codes[code]; !ok {
			t.Errorf("missing diagnostic %s", code)
		}
	}
	if got := codes["THREAD_POOL_REJECTIONS"].Evidence[0].Values["rejected_total"]; got != int64(9) {
		t.Fatalf("thread pool evidence lost: %#v", got)
	}
	if !codes["CLUSTER_HEALTH_RED"].Evidence[0].ObservedAt.Equal(now.Add(-time.Second)) {
		t.Fatal("source observation timestamp was not preserved")
	}
}

func TestEngineDoesNotFlagMissingOptionalTelemetry(t *testing.T) {
	report := Default().Evaluate(Snapshot{ClusterID: 1, CapturedAt: time.Now(), Overview: ClusterMetrics{Status: "green"}})
	if len(report.Findings) != 0 {
		t.Fatalf("missing optional telemetry should not create findings: %+v", report.Findings)
	}
}

func TestNodeShardSkewRequiresEnoughEvidence(t *testing.T) {
	rule := NodeShardSkewRule{MinimumShards: 10, SkewRatio: .5}
	if got := rule.Evaluate(Snapshot{Explorer: ExplorerMetrics{Shards: []ShardMetrics{{Node: "a", State: "STARTED"}}}}); len(got) != 0 {
		t.Fatalf("unexpected finding with one node: %+v", got)
	}
}

func TestInspectionHistoryIsAttachedAsHistoricalEvidence(t *testing.T) {
	created := time.Date(2026, 12, 10, 23, 0, 0, 0, time.UTC)
	report := Default().Evaluate(Snapshot{CapturedAt: created.Add(time.Hour), InspectionHistory: []domain.Inspection{{ID: 42, Status: "completed", FindingCount: 1, CreatedAt: created, Findings: []byte(`[{"code":"CLUSTER_RED","severity":"critical"}]`)}}})
	var contextFinding *domain.DiagnosticFinding
	for i := range report.Findings {
		if report.Findings[i].Code == "INSPECTION_HISTORY_CONTEXT" {
			contextFinding = &report.Findings[i]
			break
		}
	}
	if contextFinding == nil {
		t.Fatal("expected historical inspection context")
	}
	if contextFinding.Evidence[0].Values["inspection_id"] != int64(42) {
		t.Fatalf("missing inspection reference: %+v", contextFinding.Evidence)
	}
	codes, ok := contextFinding.Evidence[0].Values["finding_codes"].([]string)
	if !ok || len(codes) != 1 || codes[0] != "CLUSTER_RED" {
		t.Fatalf("unexpected historical codes: %#v", contextFinding.Evidence[0].Values["finding_codes"])
	}
}

func TestFindingIDsAreUniquePerIndex(t *testing.T) {
	got := (IndexReplicaRule{}).Evaluate(Snapshot{Indices: []IndexMetrics{{Name: "a", Status: "open", Primaries: 1}, {Name: "b", Status: "open", Primaries: 2}}})
	if len(got) != 2 || got[0].ID == got[1].ID {
		t.Fatalf("finding IDs must identify individual resources: %+v", got)
	}
}

func TestReportPreservesCollectionIssues(t *testing.T) {
	observed := time.Date(2026, 12, 11, 1, 0, 0, 0, time.UTC)
	report := Default().Evaluate(Snapshot{ClusterID: 3, CollectionIssues: []domain.DiagnosticCollectionIssue{{Source: "_cat/indices", Message: "forbidden", ObservedAt: observed}}})
	if len(report.CollectionIssues) != 1 || report.CollectionIssues[0].Source != "_cat/indices" || !report.CollectionIssues[0].ObservedAt.Equal(observed) {
		t.Fatalf("collection issue was not preserved: %+v", report.CollectionIssues)
	}
}

func TestUnassignedShardFindingIncludesAllocationDeciderEvidence(t *testing.T) {
	snapshot := Snapshot{
		ClusterID:  9,
		CapturedAt: time.Now().UTC(),
		Overview:   ClusterMetrics{Status: "red", UnassignedShards: 1},
		Explorer: ExplorerMetrics{Shards: []ShardMetrics{{
			Index: "logs", Shard: "2", State: "UNASSIGNED", Primary: "p", UnassignedReason: "NODE_LEFT",
			AllocationExplain: map[string]any{
				"index": "logs", "shard": float64(2), "primary": true, "can_allocate": "no",
				"node_allocation_decisions": []any{map[string]any{"node_name": "data-1", "deciders": []any{map[string]any{"decider": "disk_threshold", "decision": "NO"}}}},
			},
		}}},
	}
	var got *domain.DiagnosticFinding
	for _, item := range Default().Evaluate(snapshot).Findings {
		if item.Code == "SHARDS_UNASSIGNED" {
			got = &item
			break
		}
	}
	if got == nil {
		t.Fatal("expected unassigned shard finding")
	}
	if !strings.Contains(got.RootCause, "disk_threshold") {
		t.Fatalf("blocking decider missing from root cause: %s", got.RootCause)
	}
	if !strings.Contains(got.Recommendation, "decider") {
		t.Fatalf("actionable recommendation missing: %s", got.Recommendation)
	}
	found := false
	for _, item := range got.Evidence {
		if item.Source == "_cluster/allocation/explain" {
			found = true
		}
	}
	if !found {
		t.Fatalf("allocation explain evidence missing: %+v", got.Evidence)
	}
}

func TestConfiguredEngineDisablesRulesAndOverridesThresholds(t *testing.T) {
	snapshot := Snapshot{ClusterID: 1, CapturedAt: time.Now().UTC(), Overview: ClusterMetrics{Status: "green", HeapPercent: 85}}
	defaultReport := Default().Evaluate(snapshot)
	found := false
	for _, item := range defaultReport.Findings {
		if item.Code == "JVM_HEAP_PRESSURE" {
			found = true
		}
	}
	if !found {
		t.Fatal("expected default JVM warning at 85 percent")
	}
	config := domain.DiagnosticRuleConfig{Rules: map[string]domain.DiagnosticRuleSetting{"JVM_HEAP_PRESSURE": {Enabled: true, Thresholds: map[string]float64{"warning_percent": 90, "critical_percent": 95}}}}
	configured := Default().WithConfig(config).Evaluate(snapshot)
	for _, item := range configured.Findings {
		if item.Code == "JVM_HEAP_PRESSURE" {
			t.Fatalf("threshold override was ignored: %+v", item)
		}
	}
	config.Rules["JVM_HEAP_PRESSURE"] = domain.DiagnosticRuleSetting{Enabled: false}
	disabled := Default().WithConfig(config).Evaluate(snapshot)
	for _, item := range disabled.Findings {
		if item.Code == "JVM_HEAP_PRESSURE" {
			t.Fatalf("disabled rule emitted a finding: %+v", item)
		}
	}
}

func TestRuleCatalogIsStableAndDefensive(t *testing.T) {
	catalog := RuleCatalog()
	if len(catalog) < 15 {
		t.Fatalf("expected complete rule catalog, got %d rules", len(catalog))
	}
	seen := make(map[string]bool, len(catalog))
	for _, rule := range catalog {
		if rule.Code == "" || rule.Title == "" || seen[rule.Code] {
			t.Fatalf("invalid or duplicate rule definition: %+v", rule)
		}
		seen[rule.Code] = true
	}
	catalog[0].Title = "mutated"
	if RuleCatalog()[0].Title == "mutated" {
		t.Fatal("catalog exposed mutable package state")
	}
}

func TestValidateRuleConfigRejectsUnknownAndUnsafeThresholds(t *testing.T) {
	cases := []struct {
		name  string
		rules map[string]domain.DiagnosticRuleSetting
	}{
		{name: "unknown rule", rules: map[string]domain.DiagnosticRuleSetting{"CUSTOM_RULE": {Enabled: true}}},
		{name: "unknown threshold", rules: map[string]domain.DiagnosticRuleSetting{"JVM_HEAP_PRESSURE": {Enabled: true, Thresholds: map[string]float64{"heap_percent": 80}}}},
		{name: "out of range", rules: map[string]domain.DiagnosticRuleSetting{"JVM_HEAP_PRESSURE": {Enabled: true, Thresholds: map[string]float64{"warning_percent": 120}}}},
		{name: "inverted thresholds", rules: map[string]domain.DiagnosticRuleSetting{"JVM_HEAP_PRESSURE": {Enabled: true, Thresholds: map[string]float64{"warning_percent": 95, "critical_percent": 90}}}},
		{name: "invalid ratio", rules: map[string]domain.DiagnosticRuleSetting{"INDEX_DELETED_DOCS_HIGH": {Enabled: true, Thresholds: map[string]float64{"ratio": 1.1}}}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if err := ValidateRuleConfig(domain.DiagnosticRuleConfig{Rules: tc.rules}); err == nil {
				t.Fatal("expected invalid rule config to be rejected")
			}
		})
	}
	if err := ValidateRuleConfig(domain.DiagnosticRuleConfig{Rules: map[string]domain.DiagnosticRuleSetting{
		"JVM_HEAP_PRESSURE":       {Enabled: true, Thresholds: map[string]float64{"warning_percent": 75, "critical_percent": 92}},
		"INDEX_DELETED_DOCS_HIGH": {Enabled: true, Thresholds: map[string]float64{"minimum_deleted_docs": 50000, "ratio": 0.15}},
	}}); err != nil {
		t.Fatalf("valid rule config rejected: %v", err)
	}
}

func TestRuleConfigurationIsOwnedAndAppliedByRule(t *testing.T) {
	snapshot := Snapshot{
		ClusterID: 1, CapturedAt: time.Now().UTC(),
		Overview: ClusterMetrics{Status: "green", HeapPercent: 85},
		Indices:  []IndexMetrics{{Name: "busy", Status: "open", Primaries: 1, Docs: 1_000_000, DeletedDocs: 150_000, PrimaryStoreBytes: 10 << 30}},
	}
	config := domain.DiagnosticRuleConfig{Rules: map[string]domain.DiagnosticRuleSetting{
		"JVM_HEAP_PRESSURE":         {Enabled: true, Thresholds: map[string]float64{"warning_percent": 90, "critical_percent": 95}},
		"INDEX_DELETED_DOCS_HIGH":   {Enabled: true, Thresholds: map[string]float64{"minimum_deleted_docs": 200_000, "ratio": .2}},
		"INDEX_PRIMARY_SHARD_LARGE": {Enabled: false},
	}}
	engine := Default().WithConfig(config)
	// Mutating the caller's maps after WithConfig must not race with or alter evaluation.
	config.Rules["JVM_HEAP_PRESSURE"] = domain.DiagnosticRuleSetting{Enabled: false}
	config.Rules["INDEX_DELETED_DOCS_HIGH"].Thresholds["minimum_deleted_docs"] = 1

	report := engine.Evaluate(snapshot)
	for _, item := range report.Findings {
		switch item.Code {
		case "JVM_HEAP_PRESSURE", "INDEX_DELETED_DOCS_HIGH", "INDEX_PRIMARY_SHARD_LARGE":
			t.Errorf("caller mutation or rule-owned threshold application leaked into findings: %+v", item)
		}
	}
	// Disabling the large-shard finding must not disable the separate small-shard rule.
	small := Snapshot{CapturedAt: time.Now().UTC(), Indices: []IndexMetrics{{Name: "many-small", Status: "open", Primaries: 4, Docs: 1_000_000, PrimaryStoreBytes: 2 << 30}}}
	for _, item := range engine.Evaluate(small).Findings {
		if item.Code == "INDEX_PRIMARY_SHARD_SMALL" {
			return
		}
	}
	t.Fatal("disabling large-shard rule unexpectedly disabled small-shard findings")
}

func TestConfigurableRulesAreIsolatedAcrossConcurrentEvaluations(t *testing.T) {
	engine := Default().WithConfig(domain.DiagnosticRuleConfig{Rules: map[string]domain.DiagnosticRuleSetting{
		"JVM_HEAP_PRESSURE": {Enabled: true, Thresholds: map[string]float64{"warning_percent": 90, "critical_percent": 95}},
	}})
	snapshot := Snapshot{CapturedAt: time.Now().UTC(), Overview: ClusterMetrics{Status: "green", HeapPercent: 85}}
	for i := 0; i < 16; i++ {
		t.Run(fmt.Sprintf("worker-%d", i), func(t *testing.T) {
			t.Parallel()
			for n := 0; n < 50; n++ {
				for _, item := range engine.Evaluate(snapshot).Findings {
					if item.Code == "JVM_HEAP_PRESSURE" {
						t.Fatal("shared rule configuration was mutated across evaluations")
					}
				}
			}
		})
	}
}

func TestEachConfigurableRuleOwnsItsThresholdSemantics(t *testing.T) {
	snapshot := Snapshot{
		CapturedAt: time.Now().UTC(),
		Overview:   ClusterMetrics{Status: "green", HeapPercent: 85},
		Indices: []IndexMetrics{{
			Name: "events", Status: "open", Primaries: 1, Docs: 1_000_000,
			DeletedDocs: 150_000, PrimaryStoreBytes: 10 << 30,
		}},
	}
	config := domain.DiagnosticRuleConfig{Rules: map[string]domain.DiagnosticRuleSetting{
		"JVM_HEAP_PRESSURE":         {Enabled: true, Thresholds: map[string]float64{"warning_percent": 80, "critical_percent": 95}},
		"INDEX_DELETED_DOCS_HIGH":   {Enabled: true, Thresholds: map[string]float64{"minimum_deleted_docs": 100_000, "ratio": .1}},
		"INDEX_PRIMARY_SHARD_LARGE": {Enabled: true, Thresholds: map[string]float64{"warning_bytes": 5 << 30}},
	}}
	got := make(map[string]bool)
	for _, item := range Default().WithConfig(config).Evaluate(snapshot).Findings {
		got[item.Code] = true
	}
	for _, code := range []string{"JVM_HEAP_PRESSURE", "INDEX_DELETED_DOCS_HIGH", "INDEX_PRIMARY_SHARD_LARGE"} {
		if !got[code] {
			t.Errorf("rule-owned threshold configuration did not activate %s", code)
		}
	}
}

func TestDefaultConfigurableRulesMatchCatalogDefinitions(t *testing.T) {
	catalog := make(map[string]RuleDefinition, len(RuleCatalog()))
	for _, definition := range RuleCatalog() {
		catalog[definition.Code] = definition
	}
	for _, rule := range Default().rules {
		configurable, ok := rule.(ConfigurableRule)
		if !ok {
			continue
		}
		definition, exists := catalog[configurable.ConfigCode()]
		if !exists {
			t.Errorf("configurable rule %T references missing catalog entry %q", rule, configurable.ConfigCode())
			continue
		}
		if len(definition.Thresholds) == 0 {
			t.Errorf("configurable rule %q has no catalog thresholds", configurable.ConfigCode())
		}
	}
}
