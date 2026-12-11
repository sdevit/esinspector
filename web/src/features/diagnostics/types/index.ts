export type DiagnosticSeverity = 'critical' | 'warning' | 'info';
export type DiagnosticEvidence = { source: string; observed_at: string; values: Record<string, unknown> };
export type DiagnosticFinding = { id: string; code: string; category: string; severity: DiagnosticSeverity; title: string; summary: string; root_cause: string; recommendation: string; confidence: string; evidence: DiagnosticEvidence[] };
export type DiagnosticImpact = { entity_id: string; entity_type: string; entity_name: string; relation: string };
export type DiagnosticConfidenceFactors = { direct_evidence: number; indirect_evidence: number; temporal_evidence: number; data_quality_coverage: number; contradicting_evidence: number; missing_sources: number; failed_sources: number; stale_evidence: number };
export type DiagnosticRootCause = { id: string; kind: string; title: string; description: string; causal: boolean; relationship_type: string; confidence: number; confidence_label: string; confidence_factors: DiagnosticConfidenceFactors; finding_ids: string[]; correlation_ids: string[]; supporting_evidence_ids: string[]; contradicting_evidence_ids: string[]; impact: DiagnosticImpact[] };
export type DiagnosticRecommendation = { id: string; root_cause_ids: string[]; finding_ids: string[]; title: string; action: string; risk: string; verification: string };
export type DiagnosticReport = { cluster_id: number; generated_at: string; findings: DiagnosticFinding[]; root_causes?: DiagnosticRootCause[]; recommendations?: DiagnosticRecommendation[]; root_cause_validations?: DiagnosticRootCauseValidation[]; evidence_graph?: { entities: unknown[]; edges: unknown[]; evidence: unknown[]; correlations: unknown[]; data_quality: unknown[] }; collection_issues?: { source: string; message: string; observed_at: string }[]; summary: { critical: number; warning: number; info: number } };
export type DiagnosticRun = { id: number; cluster_id: number; generated_at: string; finding_count: number; summary: { critical: number; warning: number; info: number }; report: DiagnosticReport };
export type DiagnosticRuleSetting = { enabled: boolean; thresholds?: Record<string, number> };
export type DiagnosticRuleConfig = { cluster_id: number; rules: Record<string, DiagnosticRuleSetting>; updated_at?: string };

export type DiagnosticThresholdDefinition = { key: string; label: string; default: number; minimum: number; maximum: number; step: number; unit?: string };
export type DiagnosticRuleDefinition = { code: string; category: string; title: string; description: string; thresholds: DiagnosticThresholdDefinition[] };

export type DiagnosticMetricChange = { metric: string; before: number; after: number; delta: number; delta_percent: number; samples_before: number; samples_after: number; status: string };
export type DiagnosticInterventionResult = { intervention_id: number; title: string; action: string; occurred_at: string; before_samples: number; after_samples: number; metric_changes: DiagnosticMetricChange[]; assessment: string };
export type DiagnosticRootCauseValidation = { root_cause_id: string; status: string; first_seen_at?: string; last_seen_at?: string; duration_seconds: number; active_duration_seconds: number; metric_observation_count: number; metric_window_start?: string; metric_window_end?: string; metric_persistent: boolean; observation_count: number; observation_coverage: number; historical_support: number; historical_confidence: number; metric_changes: DiagnosticMetricChange[]; interventions: DiagnosticInterventionResult[]; causal_assessment: string; limitations: string[] };
export type DiagnosticIntervention = { id?: number; cluster_id?: number; root_cause_id: string; occurred_at: string; title: string; action: string; notes?: string; created_at?: string };
