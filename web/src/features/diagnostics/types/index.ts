export type DiagnosticSeverity = 'critical' | 'warning' | 'info';
export type DiagnosticEvidence = { source: string; observed_at: string; values: Record<string, unknown> };
export type DiagnosticFinding = { id: string; code: string; category: string; severity: DiagnosticSeverity; title: string; summary: string; root_cause: string; recommendation: string; confidence: string; evidence: DiagnosticEvidence[] };
export type DiagnosticImpact = { entity_id: string; entity_type: string; entity_name: string; relation: string };
export type DiagnosticConfidenceFactors = { direct_evidence: number; indirect_evidence: number; temporal_evidence: number; data_quality_coverage: number; contradicting_evidence: number; missing_sources: number; failed_sources: number; stale_evidence: number };
export type DiagnosticRootCause = { id: string; kind: string; title: string; description: string; causal: boolean; relationship_type: string; confidence: number; confidence_label: string; confidence_factors: DiagnosticConfidenceFactors; finding_ids: string[]; correlation_ids: string[]; supporting_evidence_ids: string[]; contradicting_evidence_ids: string[]; impact: DiagnosticImpact[] };
export type DiagnosticRecommendation = { id: string; root_cause_ids: string[]; finding_ids: string[]; title: string; action: string; risk: string; verification: string };
export type DiagnosticReport = { cluster_id: number; generated_at: string; findings: DiagnosticFinding[]; root_causes?: DiagnosticRootCause[]; recommendations?: DiagnosticRecommendation[]; evidence_graph?: { entities: unknown[]; edges: unknown[]; evidence: unknown[]; correlations: unknown[]; data_quality: unknown[] }; collection_issues?: { source: string; message: string; observed_at: string }[]; summary: { critical: number; warning: number; info: number } };
export type DiagnosticRun = { id: number; cluster_id: number; generated_at: string; finding_count: number; summary: { critical: number; warning: number; info: number }; report: DiagnosticReport };
export type DiagnosticRuleSetting = { enabled: boolean; thresholds?: Record<string, number> };
export type DiagnosticRuleConfig = { cluster_id: number; rules: Record<string, DiagnosticRuleSetting>; updated_at?: string };

export type DiagnosticThresholdDefinition = { key: string; label: string; default: number; minimum: number; maximum: number; step: number; unit?: string };
export type DiagnosticRuleDefinition = { code: string; category: string; title: string; description: string; thresholds: DiagnosticThresholdDefinition[] };
