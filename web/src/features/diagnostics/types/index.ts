export type DiagnosticSeverity = 'critical' | 'warning' | 'info';
export type DiagnosticEvidence = { source: string; observed_at: string; values: Record<string, unknown> };
export type DiagnosticFinding = { id: string; code: string; category: string; severity: DiagnosticSeverity; title: string; summary: string; root_cause: string; recommendation: string; confidence: string; evidence: DiagnosticEvidence[] };
export type DiagnosticReport = { cluster_id: number; generated_at: string; findings: DiagnosticFinding[]; collection_issues?: { source: string; message: string; observed_at: string }[]; summary: { critical: number; warning: number; info: number } };
export type DiagnosticRun = { id: number; cluster_id: number; generated_at: string; finding_count: number; summary: { critical: number; warning: number; info: number }; report: DiagnosticReport };
export type DiagnosticRuleSetting = { enabled: boolean; thresholds?: Record<string, number> };
export type DiagnosticRuleConfig = { cluster_id: number; rules: Record<string, DiagnosticRuleSetting>; updated_at?: string };

export type DiagnosticThresholdDefinition = { key: string; label: string; default: number; minimum: number; maximum: number; step: number; unit?: string };
export type DiagnosticRuleDefinition = { code: string; category: string; title: string; description: string; thresholds: DiagnosticThresholdDefinition[] };
