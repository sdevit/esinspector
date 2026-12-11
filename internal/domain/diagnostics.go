package domain

import (
	"encoding/json"
	"time"
)

type DiagnosticSeverity string

const (
	DiagnosticCritical DiagnosticSeverity = "critical"
	DiagnosticWarning  DiagnosticSeverity = "warning"
	DiagnosticInfo     DiagnosticSeverity = "info"
)

type DiagnosticEvidence struct {
	ID         string         `json:"id,omitempty"`
	Source     string         `json:"source"`
	EntityID   string         `json:"entity_id,omitempty"`
	ObservedAt time.Time      `json:"observed_at"`
	Status     string         `json:"status,omitempty"`
	Strength   string         `json:"strength,omitempty"`
	Freshness  string         `json:"freshness,omitempty"`
	Values     map[string]any `json:"values"`
}

type DiagnosticEntity struct {
	ID       string `json:"id"`
	Type     string `json:"type"`
	Name     string `json:"name"`
	ParentID string `json:"parent_id,omitempty"`
}

type DiagnosticEntityEdge struct {
	From string `json:"from"`
	To   string `json:"to"`
	Type string `json:"type"`
}

type DiagnosticCorrelation struct {
	ID          string    `json:"id"`
	Kind        string    `json:"kind"`
	EntityIDs   []string  `json:"entity_ids"`
	EvidenceIDs []string  `json:"evidence_ids"`
	WindowStart time.Time `json:"window_start,omitempty"`
	WindowEnd   time.Time `json:"window_end,omitempty"`
	Strength    string    `json:"strength"`
	Causal      bool      `json:"causal"`
	Explanation string    `json:"explanation"`
}

type DiagnosticDataQuality struct {
	Source  string    `json:"source"`
	Status  string    `json:"status"`
	Message string    `json:"message,omitempty"`
	At      time.Time `json:"at,omitempty"`
}

type DiagnosticEvidenceGraph struct {
	Entities     []DiagnosticEntity      `json:"entities"`
	Edges        []DiagnosticEntityEdge  `json:"edges"`
	Evidence     []DiagnosticEvidence    `json:"evidence"`
	Correlations []DiagnosticCorrelation `json:"correlations"`
	DataQuality  []DiagnosticDataQuality `json:"data_quality"`
}

type DiagnosticFinding struct {
	ID             string               `json:"id"`
	Code           string               `json:"code"`
	Category       string               `json:"category"`
	Severity       DiagnosticSeverity   `json:"severity"`
	Title          string               `json:"title"`
	Summary        string               `json:"summary"`
	RootCause      string               `json:"root_cause"`
	Recommendation string               `json:"recommendation"`
	Confidence     string               `json:"confidence"`
	Evidence       []DiagnosticEvidence `json:"evidence"`
	EvidenceRefs   []string             `json:"evidence_refs,omitempty"`
}

type DiagnosticCollectionIssue struct {
	Source     string    `json:"source"`
	Message    string    `json:"message"`
	ObservedAt time.Time `json:"observed_at"`
}

type DiagnosticReport struct {
	ClusterID        int64                       `json:"cluster_id"`
	GeneratedAt      time.Time                   `json:"generated_at"`
	Findings         []DiagnosticFinding         `json:"findings"`
	CollectionIssues []DiagnosticCollectionIssue `json:"collection_issues,omitempty"`
	EvidenceGraph    DiagnosticEvidenceGraph     `json:"evidence_graph"`
	Summary          DiagnosticSummary           `json:"summary"`
}

type DiagnosticSummary struct {
	Critical int `json:"critical"`
	Warning  int `json:"warning"`
	Info     int `json:"info"`
}

// DiagnosticRuleConfig is persisted per cluster. Threshold keys are rule-specific.
type DiagnosticRuleConfig struct {
	ClusterID int64                            `json:"cluster_id"`
	Rules     map[string]DiagnosticRuleSetting `json:"rules"`
	UpdatedAt time.Time                        `json:"updated_at"`
}
type DiagnosticRuleSetting struct {
	Enabled    bool               `json:"enabled"`
	Thresholds map[string]float64 `json:"thresholds,omitempty"`
}
type DiagnosticRun struct {
	ID           int64             `json:"id"`
	ClusterID    int64             `json:"cluster_id"`
	GeneratedAt  time.Time         `json:"generated_at"`
	FindingCount int               `json:"finding_count"`
	Summary      DiagnosticSummary `json:"summary"`
	Report       json.RawMessage   `json:"report"`
}
