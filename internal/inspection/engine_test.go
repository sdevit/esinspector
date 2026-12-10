package inspection

import (
	"github.com/sdevit/esinspector/internal/cluster"
	"testing"
)

func TestDefaultEngineFindsIndependentIssues(t *testing.T) {
	got := Default().Run(Snapshot{Overview: cluster.Overview{HeapPercent: 85, UnassignedShards: 2, Shards: 1200}, Indices: []cluster.Index{{Name: "logs", Docs: 800000, DeletedDocs: 300000}}})
	if len(got) != 4 {
		t.Fatalf("want 4 findings, got %d: %+v", len(got), got)
	}
	codes := map[string]bool{}
	for _, f := range got {
		codes[f.Code] = true
	}
	for _, code := range []string{"JVM_HEAP_HIGH", "SHARDS_UNASSIGNED", "SHARD_COUNT_HIGH", "INDEX_DELETED_DOCS"} {
		if !codes[code] {
			t.Errorf("missing finding %s", code)
		}
	}
}
func TestDefaultEngineReportsHealthyBaseline(t *testing.T) {
	got := Default().Run(Snapshot{})
	if len(got) != 1 || got[0].Code != "NO_FINDINGS" {
		t.Fatalf("unexpected healthy result: %+v", got)
	}
}
