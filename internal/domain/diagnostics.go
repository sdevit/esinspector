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
	Source     string         `json:"source"`
	ObservedAt time.Time      `json:"observed_at"`
	Values     map[string]any `json:"values"`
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
