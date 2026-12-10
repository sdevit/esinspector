// Package inspection evaluates cluster snapshots using independently testable rules.
package inspection

import (
	"fmt"

	"github.com/sdevit/esinspector/internal/cluster"
)

type Finding struct {
	Severity       string `json:"severity"`
	Code           string `json:"code"`
	Title          string `json:"title"`
	Detail         string `json:"detail"`
	Recommendation string `json:"recommendation"`
	Evidence       any    `json:"evidence,omitempty"`
}
type Snapshot struct {
	Overview cluster.Overview
	Indices  []cluster.Index
}
type Rule interface{ Evaluate(Snapshot) []Finding }
type Engine struct{ rules []Rule }

func New(rules ...Rule) *Engine { return &Engine{rules: append([]Rule(nil), rules...)} }
func Default() *Engine {
	return New(JVMHeapRule{Warning: 80, Critical: 90}, UnassignedShardsRule{}, ShardCountRule{Warning: 1000}, DeletedDocumentsRule{Minimum: 100000, Ratio: 0.20})
}
func (e *Engine) Run(s Snapshot) []Finding {
	out := []Finding{}
	for _, r := range e.rules {
		out = append(out, r.Evaluate(s)...)
	}
	if len(out) == 0 {
		out = append(out, Finding{Severity: "info", Code: "NO_FINDINGS", Title: "No threshold findings", Detail: "The current baseline checks did not detect issues above their configured thresholds.", Recommendation: "Continue monitoring and add scenario-specific inspection rules for your workload."})
	}
	return out
}

type JVMHeapRule struct{ Warning, Critical float64 }

func (r JVMHeapRule) Evaluate(s Snapshot) []Finding {
	v := s.Overview.HeapPercent
	if v < r.Warning {
		return nil
	}
	severity := "warning"
	if v >= r.Critical {
		severity = "critical"
	}
	return []Finding{{Severity: severity, Code: "JVM_HEAP_HIGH", Title: "JVM heap usage is high", Detail: fmt.Sprintf("Average JVM heap usage across nodes is %.1f%%.", v), Recommendation: "Identify nodes with sustained heap pressure, inspect GC and hot threads, then correlate with shard count, fielddata, request cache and large aggregations.", Evidence: v}}
}

type UnassignedShardsRule struct{}

func (UnassignedShardsRule) Evaluate(s Snapshot) []Finding {
	v := s.Overview.UnassignedShards
	if v <= 0 {
		return nil
	}
	return []Finding{{Severity: "critical", Code: "SHARDS_UNASSIGNED", Title: "Unassigned shards detected", Detail: fmt.Sprintf("The cluster has %d unassigned shards.", v), Recommendation: "Inspect _cluster/allocation/explain and resolve disk watermarks, allocation filters, or node capacity before changing allocation settings.", Evidence: v}}
}

type ShardCountRule struct{ Warning int }

func (r ShardCountRule) Evaluate(s Snapshot) []Finding {
	v := s.Overview.Shards
	if v <= r.Warning {
		return nil
	}
	return []Finding{{Severity: "warning", Code: "SHARD_COUNT_HIGH", Title: "High cluster shard count", Detail: fmt.Sprintf("The cluster reports %d shards.", v), Recommendation: "Review shard sizing and per-node shard density. Consolidate small indices where appropriate; do not force-merge active write indices.", Evidence: v}}
}

type DeletedDocumentsRule struct {
	Minimum int64
	Ratio   float64
}

func (r DeletedDocumentsRule) Evaluate(s Snapshot) []Finding {
	out := []Finding{}
	for _, i := range s.Indices {
		total := i.Docs + i.DeletedDocs
		if i.DeletedDocs < r.Minimum || total <= 0 {
			continue
		}
		ratio := float64(i.DeletedDocs) / float64(total)
		if ratio < r.Ratio {
			continue
		}
		out = append(out, Finding{Severity: "warning", Code: "INDEX_DELETED_DOCS", Title: "High deleted-document ratio", Detail: fmt.Sprintf("Index %s has %d deleted documents (%.1f%% of live + deleted docs).", i.Name, i.DeletedDocs, 100*ratio), Recommendation: "Check segment and merge statistics. For read-only indices, evaluate a controlled force-merge after checking disk headroom and I/O impact.", Evidence: map[string]any{"index": i.Name, "deleted_docs": i.DeletedDocs, "ratio": ratio}})
	}
	return out
}
