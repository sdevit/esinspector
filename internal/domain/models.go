package domain

import (
	"encoding/json"
	"time"
)

type Cluster struct {
	ID                 int64     `json:"id"`
	Name               string    `json:"name"`
	Endpoint           string    `json:"endpoint"`
	AuthType           string    `json:"auth_type"`
	Username           string    `json:"-"`
	Password           string    `json:"-"`
	APIKey             string    `json:"-"`
	InsecureSkipVerify bool      `json:"insecure_skip_verify"`
	Version            string    `json:"version,omitempty"`
	Distribution       string    `json:"distribution,omitempty"`
	CreatedAt          time.Time `json:"created_at"`
}
type DevtoolsEntry struct {
	ID         int64     `json:"id"`
	ClusterID  int64     `json:"cluster_id"`
	Method     string    `json:"method"`
	Path       string    `json:"path"`
	Body       string    `json:"body"`
	StatusCode int       `json:"status_code"`
	DurationMS int64     `json:"duration_ms"`
	CreatedAt  time.Time `json:"created_at"`
}
type OperationAudit struct {
	ID         int64     `json:"id"`
	ClusterID  int64     `json:"cluster_id"`
	Method     string    `json:"method"`
	Path       string    `json:"path"`
	Body       string    `json:"body"`
	StatusCode int       `json:"status_code"`
	DurationMS int64     `json:"duration_ms"`
	Outcome    string    `json:"outcome"`
	Error      string    `json:"error,omitempty"`
	Confirmed  bool      `json:"confirmed"`
	CreatedAt  time.Time `json:"created_at"`
}
type Inspection struct {
	ID           int64           `json:"id"`
	ClusterID    int64           `json:"cluster_id"`
	Status       string          `json:"status"`
	FindingCount int             `json:"finding_count"`
	Findings     json.RawMessage `json:"findings"`
	CreatedAt    time.Time       `json:"created_at"`
}
