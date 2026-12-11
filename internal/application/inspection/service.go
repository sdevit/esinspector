// Package inspection implements inspection history and diagnostic analysis use cases.
package inspection

import (
	"context"
	"encoding/json"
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
	indices, err := cl.Indices(ctx)
	if err != nil {
		return domain.DiagnosticReport{}, err
	}
	indicesAt := time.Now().UTC()
	explorer, err := cl.Explorer(ctx)
	if err != nil {
		return domain.DiagnosticReport{}, err
	}
	explorerAt := time.Now().UTC()
	history, historyErr := s.records.ListInspections(id)
	if historyErr != nil {
		return domain.DiagnosticReport{}, historyErr
	}
	return s.engine.Evaluate(diagnostics.Snapshot{ClusterID: id, CapturedAt: captured, Overview: o, OverviewObservedAt: overviewAt, Indices: indices, IndicesObservedAt: indicesAt, Explorer: explorer, ExplorerObservedAt: explorerAt, InspectionHistory: history}), nil
}
