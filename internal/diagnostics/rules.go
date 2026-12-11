package diagnostics

import (
	"fmt"
	"math"
	"sort"

	"github.com/sdevit/esinspector/internal/domain"
)

// ThresholdDefinition describes a user-configurable numeric threshold. The
// catalog is the single source of truth for API validation and UI metadata.
type ThresholdDefinition struct {
	Key     string  `json:"key"`
	Label   string  `json:"label"`
	Default float64 `json:"default"`
	Minimum float64 `json:"minimum"`
	Maximum float64 `json:"maximum"`
	Step    float64 `json:"step"`
	Unit    string  `json:"unit,omitempty"`
}

type RuleDefinition struct {
	Code        string                `json:"code"`
	Category    string                `json:"category"`
	Title       string                `json:"title"`
	Description string                `json:"description"`
	Thresholds  []ThresholdDefinition `json:"thresholds"`
}

var ruleDefinitions = []RuleDefinition{
	{Code: "CLUSTER_HEALTH_RED", Category: "availability", Title: "Cluster RED health", Description: "Detect unavailable primary shards and RED cluster health."},
	{Code: "CLUSTER_HEALTH_YELLOW", Category: "availability", Title: "Cluster YELLOW health", Description: "Detect replica allocation problems and YELLOW cluster health."},
	{Code: "SHARDS_UNASSIGNED", Category: "availability", Title: "Unassigned shards", Description: "Detect unassigned primary and replica shards."},
	{Code: "JVM_HEAP_PRESSURE", Category: "performance", Title: "JVM heap pressure", Description: "Warn and alert on highest node heap usage.", Thresholds: []ThresholdDefinition{
		{Key: "warning_percent", Label: "Warning %", Default: 80, Minimum: 1, Maximum: 99, Step: 1, Unit: "%"},
		{Key: "critical_percent", Label: "Critical %", Default: 90, Minimum: 1, Maximum: 100, Step: 1, Unit: "%"},
	}},
	{Code: "THREAD_POOL_REJECTIONS", Category: "performance", Title: "Thread-pool rejections", Description: "Detect cumulative thread-pool task rejections."},
	{Code: "SHARD_PLACEMENT_SKEW", Category: "shards", Title: "Shard placement skew", Description: "Detect uneven shard distribution across data nodes."},
	{Code: "INDEX_WITHOUT_REPLICAS", Category: "index", Title: "Indices without replicas", Description: "Detect open indices with no replica copies."},
	{Code: "INSPECTION_HISTORY_CONTEXT", Category: "diagnostics", Title: "Inspection history context", Description: "Include previous inspection context in diagnostic findings."},
	{Code: "INDEX_DELETED_DOCS_HIGH", Category: "index", Title: "Deleted documents", Description: "Detect large deleted-document counts and ratios.", Thresholds: []ThresholdDefinition{
		{Key: "minimum_deleted_docs", Label: "Minimum deleted docs", Default: 100000, Minimum: 1, Maximum: 1e12, Step: 1000},
		{Key: "ratio", Label: "Ratio (0–1)", Default: 0.2, Minimum: 0.001, Maximum: 1, Step: 0.01},
	}},
	{Code: "INDEX_PRIMARY_SHARD_LARGE", Category: "index", Title: "Large primary shards", Description: "Flag indices whose average primary shard exceeds this size.", Thresholds: []ThresholdDefinition{
		{Key: "warning_bytes", Label: "Warning threshold (bytes)", Default: 50 << 30, Minimum: 1, Maximum: 1 << 50, Step: 1 << 30, Unit: "bytes"},
	}},
	{Code: "INDEX_PRIMARY_SHARD_SMALL", Category: "index", Title: "Small primary shards", Description: "Detect indices with many documents spread across small shards."},
	{Code: "PERFORMANCE_NODE_CPU_HIGH", Category: "performance", Title: "Node CPU critical", Description: "Detect nodes with sustained high CPU utilization."},
	{Code: "PERFORMANCE_NODE_CPU_ELEVATED", Category: "performance", Title: "Node CPU elevated", Description: "Detect nodes with elevated CPU utilization."},
	{Code: "PERFORMANCE_JVM_HEAP_HIGH", Category: "performance", Title: "Performance JVM heap pressure", Description: "Detect high heap usage using sampled telemetry."},
	{Code: "PERFORMANCE_THREAD_POOL_CONGESTION", Category: "performance", Title: "Thread-pool congestion", Description: "Detect queued work and rejected-task rate from sample deltas."},
	{Code: "PERFORMANCE_GC_PRESSURE", Category: "performance", Title: "GC pressure", Description: "Detect elevated GC time over the recent sample window."},
}

// RuleCatalog returns stable, UI-ready metadata without exposing mutable
// package state. Definitions are sorted by category and code for consistency.
func RuleCatalog() []RuleDefinition {
	out := make([]RuleDefinition, len(ruleDefinitions))
	for i, definition := range ruleDefinitions {
		out[i] = definition
		out[i].Thresholds = append([]ThresholdDefinition(nil), definition.Thresholds...)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Category != out[j].Category {
			return out[i].Category < out[j].Category
		}
		return out[i].Code < out[j].Code
	})
	return out
}

// ValidateRuleConfig rejects unknown rules, unknown thresholds and unsafe
// values before configuration reaches persistent storage or evaluation.
func ValidateRuleConfig(config domain.DiagnosticRuleConfig) error {
	definitions := make(map[string]RuleDefinition, len(ruleDefinitions))
	for _, definition := range ruleDefinitions {
		definitions[definition.Code] = definition
	}
	for code, setting := range config.Rules {
		definition, ok := definitions[code]
		if !ok {
			return fmt.Errorf("unknown diagnostic rule %q", code)
		}
		allowed := make(map[string]ThresholdDefinition, len(definition.Thresholds))
		for _, threshold := range definition.Thresholds {
			allowed[threshold.Key] = threshold
		}
		for key, value := range setting.Thresholds {
			threshold, ok := allowed[key]
			if !ok {
				return fmt.Errorf("unknown threshold %s for rule %s", key, code)
			}
			if math.IsNaN(value) || math.IsInf(value, 0) || value < threshold.Minimum || value > threshold.Maximum {
				return fmt.Errorf("threshold %s for rule %s must be between %g and %g", key, code, threshold.Minimum, threshold.Maximum)
			}
		}
	}
	if setting, ok := config.Rules["JVM_HEAP_PRESSURE"]; ok {
		warning, critical := setting.Thresholds["warning_percent"], setting.Thresholds["critical_percent"]
		if warning == 0 {
			warning = 80
		}
		if critical == 0 {
			critical = 90
		}
		if critical <= warning {
			return fmt.Errorf("JVM critical_percent must exceed warning_percent")
		}
	}
	return nil
}
