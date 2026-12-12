import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, Collapse, Descriptions, Divider, Empty, Input, InputNumber, Select, Space, Spin, Statistic, Switch, Table, Tabs, Tag, Typography, message } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import { ReloadOutlined, SearchOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { useDiagnostics } from '../hooks/useDiagnostics';
import type { DiagnosticFinding, DiagnosticSeverity, DiagnosticRuleConfig, DiagnosticRun, DiagnosticReport, DiagnosticRootCause, DiagnosticKnowledgeEntry } from '../types';
import { useDiagnosticsHistory } from '../hooks/useDiagnosticsHistory';
import { useDiagnosticRules, useDiagnosticRuleCatalog } from '../hooks/useDiagnosticRules';
import { api } from '@/services/api';

const { Text, Paragraph, Title } = Typography;
const severityColor: Record<DiagnosticSeverity, string> = { critical: 'red', warning: 'orange', info: 'blue' };
const severityLabel: Record<DiagnosticSeverity, string> = { critical: 'Critical', warning: 'Warning', info: 'Info' };
const localDateTime = () => { const now = new Date(); return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };

function Evidence({ finding }: { finding: DiagnosticFinding }) {
  return <div className="diagnostic-detail">
    <Descriptions size="small" column={{ xs: 1, sm: 2 }} bordered>
      <Descriptions.Item label="Category">{finding.category}</Descriptions.Item>
      <Descriptions.Item label="Confidence"><Tag color={finding.confidence === 'high' ? 'green' : 'default'}>{finding.confidence || 'unknown'}</Tag></Descriptions.Item>
      <Descriptions.Item label="Root cause" span={2}>{finding.root_cause || 'Not determined'}</Descriptions.Item>
      <Descriptions.Item label="Recommended action" span={2}><Text strong>{finding.recommendation || 'Review the collected evidence.'}</Text></Descriptions.Item>
    </Descriptions>
    <Collapse ghost items={[{ key: 'evidence', label: `Evidence (${finding.evidence?.length ?? 0})`, children: finding.evidence?.length ? <Space direction="vertical" style={{ width: '100%' }}>
      {finding.evidence.map((item, index) => <Card size="small" key={`${item.source}-${index}`} title={<Space><Text code>{item.source}</Text><Text type="secondary">{item.observed_at ? new Date(item.observed_at).toLocaleString() : 'Timestamp unavailable'}</Text></Space>}><pre className="diagnostic-evidence">{JSON.stringify(item.values, null, 2)}</pre></Card>)}
    </Space> : <Text type="secondary">No evidence was attached to this finding.</Text> }]} />
  </div>;
}

function RootCauseAnalysis({ report, clusterId, onInterventionSaved }: { report: DiagnosticReport; clusterId: number; onInterventionSaved: () => void }) {
  const rootCauses = report.root_causes ?? [];
  const recommendations = report.recommendations ?? [];
  const validations = report.root_cause_validations ?? [];
  const [drafts, setDrafts] = useState<Record<string, { title: string; action: string; occurredAt: string; controls: string; confounders: string }>>({});
  const updateDraft = (rootCauseId: string, patch: Partial<{ title: string; action: string; occurredAt: string; controls: string; confounders: string }>) => setDrafts(current => { const previous = current[rootCauseId] ?? { title: '', action: '', occurredAt: localDateTime(), controls: '', confounders: '' }; return { ...current, [rootCauseId]: { ...previous, ...patch } }; });
  const [saving, setSaving] = useState<string>();
  const saveIntervention = async (rootCauseId: string) => {
    const draft = drafts[rootCauseId];
    if (!draft?.title?.trim() || !draft?.action?.trim()) { message.warning('Enter the intervention title and action'); return; }
    setSaving(rootCauseId);
    try {
      const confounders = Object.fromEntries(draft.confounders.split('\n').map(line => line.trim()).filter(Boolean).map(line => { const separator = line.indexOf('='); return separator < 1 ? ['', ''] : [line.slice(0, separator).trim(), line.slice(separator + 1).trim()]; }).filter(([key, value]) => key && value));
      await api.recordDiagnosticIntervention(clusterId, { root_cause_id: rootCauseId, title: draft.title.trim(), action: draft.action.trim(), occurred_at: new Date(draft.occurredAt).toISOString(), control_node_ids: draft.controls.split(',').map(value => value.trim()).filter(Boolean), confounders });
      message.success('Intervention recorded. Refresh diagnostics after the post-intervention observation window.');
      updateDraft(rootCauseId, { title: '', action: '', occurredAt: localDateTime(), controls: '', confounders: '' });
      onInterventionSaved();
    } catch (error: any) { message.error(error.message || 'Could not record intervention'); }
    finally { setSaving(undefined); }
  };
  return <Card title="Root cause analysis" extra={<Text type="secondary">{rootCauses.length} candidate(s)</Text>} style={{ marginBottom: 16 }}>
    {!rootCauses.length ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No root-cause candidates can be established from the current evidence." /> : <Space direction="vertical" style={{ width: '100%' }} size={12}>
      {rootCauses.map(root => {
        const linked = recommendations.filter(item => item.root_cause_ids.includes(root.id));
        const impact = root.impact ?? [];
        return <Card key={root.id} size="small" title={<Space wrap><Text strong>{root.title}</Text><Tag color={root.causal ? 'green' : 'blue'}>{root.causal ? 'Evidence-backed causal relation' : root.relationship_type.replaceAll('_', ' ')}</Tag><Tag color={root.confidence_label === 'high' ? 'green' : root.confidence_label === 'medium' ? 'gold' : 'default'}>{root.confidence_label} · {(root.confidence * 100).toFixed(0)}%</Tag></Space>}>
          <Paragraph>{root.description}</Paragraph>
          <Descriptions size="small" column={{ xs: 1, sm: 2 }}>
            <Descriptions.Item label="Linked findings">{root.finding_ids?.length ?? 0}</Descriptions.Item>
            <Descriptions.Item label="Correlations">{root.correlation_ids?.length ?? 0}</Descriptions.Item>
            <Descriptions.Item label="Supporting evidence">{root.supporting_evidence_ids?.length ?? 0}</Descriptions.Item>
            <Descriptions.Item label="Contradicting evidence">{root.contradicting_evidence_ids?.length ?? 0}</Descriptions.Item>
          </Descriptions>
          {!!impact.length && <div style={{ marginBottom: 8 }}><Text type="secondary">Impact scope: </Text><Space wrap>{impact.map(item => <Tag key={item.entity_id}>{item.entity_type}: {item.entity_name}</Tag>)}</Space></div>}
          <Collapse ghost items={[
            { key: 'confidence', label: 'Confidence factors', children: <pre className="diagnostic-evidence">{JSON.stringify(root.confidence_factors, null, 2)}</pre> },
            { key: 'evidence', label: 'Evidence references', children: <Descriptions size="small" column={1}><Descriptions.Item label="Supporting">{root.supporting_evidence_ids?.join(', ') || 'None'}</Descriptions.Item><Descriptions.Item label="Contradicting">{root.contradicting_evidence_ids?.join(', ') || 'None'}</Descriptions.Item></Descriptions> },
          ]} />
          {linked.map(item => <Card key={item.id} type="inner" size="small" title={item.title} style={{ marginTop: 8 }}>
            <Paragraph>{item.action}</Paragraph>
            <Paragraph><Text strong>Risk: </Text>{item.risk}</Paragraph>
            <Paragraph style={{ marginBottom: 0 }}><Text strong>Verification: </Text>{item.verification}</Paragraph>
          </Card>)}
          <Card type="inner" size="small" title="Record an intervention" style={{ marginTop: 8 }}>
            <Alert type="info" showIcon message="Record an action that was actually performed. This only annotates the timeline; it does not execute cluster operations." style={{ marginBottom: 8 }} />
            <Space direction="vertical" style={{ width: '100%' }}>
              <Input placeholder="Intervention title" value={drafts[root.id]?.title ?? ''} onChange={event => updateDraft(root.id, { title: event.target.value })} />
              <Input.TextArea rows={2} placeholder="Describe the actual change performed" value={drafts[root.id]?.action ?? ''} onChange={event => updateDraft(root.id, { action: event.target.value })} />
              <Input placeholder="Control node IDs or names, comma separated (optional)" value={drafts[root.id]?.controls ?? ''} onChange={event => updateDraft(root.id, { controls: event.target.value })} />
              <Input.TextArea rows={2} placeholder={'Confounders, one per line: traffic=stable\nworkload_mix=unchanged\ndeployment=none'} value={drafts[root.id]?.confounders ?? ''} onChange={event => updateDraft(root.id, { confounders: event.target.value })} />
              <Space wrap><Text type="secondary">Occurred at</Text><Input type="datetime-local" value={drafts[root.id]?.occurredAt ?? localDateTime()} onChange={event => updateDraft(root.id, { occurredAt: event.target.value })} /><Button size="small" type="primary" loading={saving === root.id} onClick={() => saveIntervention(root.id)}>Record intervention</Button></Space>
            </Space>
          </Card>
        </Card>;
      })}
    </Space>}
    {!!report.evidence_graph?.correlations?.length && <>
      <Divider style={{ margin: '16px 0' }} />
      <Title level={5}>Cross-signal correlations</Title>
      <Alert type="info" showIcon message="Temporal and structural associations are not causal proof. Search/Indexing values are node-level interval averages, not client p95/p99 latency." style={{ marginBottom: 8 }} />
      <Table size="small" pagination={{ pageSize: 6 }} rowKey="id" dataSource={report.evidence_graph.correlations} columns={[
        { title: 'Signal', dataIndex: 'kind', render: (value: string) => <Tag>{value.replaceAll('_', ' ')}</Tag> },
        { title: 'Entities', dataIndex: 'entity_ids', render: (value: string[]) => value?.join(' · ') },
        { title: 'Observation window', render: (_: unknown, item: any) => item.window_start && item.window_end ? `${new Date(item.window_start).toLocaleString()} – ${new Date(item.window_end).toLocaleString()}` : '—' },
        { title: 'Relationship', dataIndex: 'strength', render: (value: string, item: any) => <Tag color={item.causal ? 'green' : 'blue'}>{item.causal ? 'Causal evidence' : value}</Tag> },
        { title: 'Interpretation', dataIndex: 'explanation', render: (value: string) => <Text>{value}</Text> },
      ]} />
    </>}
    <Divider style={{ margin: '16px 0' }} />
    <Title level={5}>Historical validation</Title>
    <Alert type="info" showIcon message="Historical confidence is an evidence-coverage adjustment, not a statistical probability. Intervention comparisons are observational and do not independently prove causality." style={{ marginBottom: 8 }} />
    {!validations.length ? <Text type="secondary">Historical validation will become meaningful after multiple diagnostic runs.</Text> : <Space direction="vertical" style={{ width: '100%' }}>
      {validations.map(item => <Card key={item.root_cause_id} size="small" title={<Space wrap><Text strong>{rootCauses.find(root => root.id === item.root_cause_id)?.title ?? item.root_cause_id}</Text><Tag color={item.status === 'persistent' ? 'orange' : item.status === 'resolved' ? 'green' : item.status === 'recurring' ? 'purple' : item.status === 'unverified' ? 'warning' : 'default'}>{item.status}</Tag><Tag>Historical confidence {(item.historical_confidence * 100).toFixed(0)}%</Tag></Space>}>
        <Descriptions size="small" column={{ xs: 1, sm: 2 }}><Descriptions.Item label="Observations">{item.observation_count}</Descriptions.Item><Descriptions.Item label="Duration">{Math.round(item.duration_seconds)}s (active {Math.round(item.active_duration_seconds)}s)</Descriptions.Item><Descriptions.Item label="Metric samples">{item.metric_observation_count}{item.metric_persistent ? ' · sustained' : ''}</Descriptions.Item><Descriptions.Item label="Metric window">{item.metric_window_start ? `${new Date(item.metric_window_start).toLocaleTimeString()} – ${new Date(item.metric_window_end!).toLocaleTimeString()}` : '—'}</Descriptions.Item><Descriptions.Item label="Historical support">{(item.historical_support * 100).toFixed(0)}%</Descriptions.Item><Descriptions.Item label="Data coverage">{(item.observation_coverage * 100).toFixed(0)}%</Descriptions.Item><Descriptions.Item label="First seen">{item.first_seen_at ? new Date(item.first_seen_at).toLocaleString() : '—'}</Descriptions.Item><Descriptions.Item label="Last seen">{item.last_seen_at ? new Date(item.last_seen_at).toLocaleString() : '—'}</Descriptions.Item><Descriptions.Item label="Intervention assessment">{item.causal_assessment}</Descriptions.Item></Descriptions>
        {!!item.metric_changes?.length && <Table size="small" pagination={false} rowKey="metric" dataSource={item.metric_changes} columns={[{ title: 'Metric', dataIndex: 'metric' }, { title: 'Before', dataIndex: 'before', render: (v: number) => v.toFixed(1) }, { title: 'After', dataIndex: 'after', render: (v: number) => v.toFixed(1) }, { title: 'Change', dataIndex: 'delta_percent', render: (v: number) => `${v.toFixed(1)}%` }, { title: 'Status', dataIndex: 'status' }]} />}
        {item.interventions?.map(event => <Card key={event.intervention_id} size="small" style={{ marginTop: 8 }} title={event.title}><Paragraph>{event.action}</Paragraph>{!!event.confounders && !!Object.keys(event.confounders).length && <Descriptions size="small" column={1}>{Object.entries(event.confounders).map(([key, value]) => <Descriptions.Item key={key} label={key}>{value}</Descriptions.Item>)}</Descriptions>}<Alert type={event.assessment === 'improvement_observed' || event.assessment === 'controlled_improvement_observed' ? 'success' : event.assessment === 'worsening_observed' || event.assessment === 'controlled_worsening_observed' ? 'warning' : 'info'} showIcon message={event.assessment} description={`${event.before_samples} treated pre / ${event.after_samples} treated post; ${event.control_before_samples ?? 0} control pre / ${event.control_after_samples ?? 0} control post. ITS and difference-in-differences are observational support, not proof of causality.`} />{!!event.metric_changes?.length && <Table size="small" pagination={false} rowKey="metric" dataSource={event.metric_changes} columns={[{ title: 'Metric', dataIndex: 'metric' }, { title: 'Before', dataIndex: 'before', render: (v: number) => v.toFixed(2) }, { title: 'After', dataIndex: 'after', render: (v: number) => v.toFixed(2) }, { title: 'Change', dataIndex: 'delta_percent', render: (v: number) => `${v.toFixed(1)}%` }, { title: 'Status', dataIndex: 'status' }]} />}{!!event.its?.length && <Table size="small" pagination={false} rowKey="metric" dataSource={event.its} columns={[{ title: 'ITS metric', dataIndex: 'metric' }, { title: 'Pre slope/min', dataIndex: 'pre_slope_per_minute', render: (v: number) => v.toFixed(2) }, { title: 'Post slope/min', dataIndex: 'post_slope_per_minute', render: (v: number) => v.toFixed(2) }, { title: 'Level change', dataIndex: 'level_change', render: (v: number) => v.toFixed(2) }, { title: 'Control Δ', dataIndex: 'control_level_change', render: (v: number) => v.toFixed(2) }, { title: 'DiD', dataIndex: 'difference_in_differences', render: (v: number) => v.toFixed(2) }, { title: 'Assessment', dataIndex: 'status' }]} />}</Card>)}
        {!!item.limitations?.length && <ul>{item.limitations.map((limitation, index) => <li key={index}><Text type="secondary">{limitation}</Text></li>)}</ul>}
      </Card>)}
    </Space>}
  </Card>;
}

function RootCauseKnowledgeBase({ clusterId, rootCauses }: { clusterId: number; rootCauses: DiagnosticRootCause[] }) {
  const [entries, setEntries] = useState<DiagnosticKnowledgeEntry[]>([]);
  const [outcomes, setOutcomes] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string>();
  const refresh = async () => { try { setEntries(await api.diagnosticKnowledgeBase()); } catch (error: any) { message.error(error.message || 'Could not load root-cause knowledge base'); } };
  useEffect(() => { void refresh(); }, [clusterId]);
  const submit = async (root: DiagnosticRootCause) => {
    if (!outcomes[root.id]) { message.warning('Choose a review outcome first'); return; }
    setSaving(root.id);
    try {
      await api.reviewDiagnosticRootCause(clusterId, { root_cause_id: root.id, outcome: (outcomes[root.id] || 'inconclusive') as 'confirmed' | 'rejected' | 'inconclusive', notes: notes[root.id] || '' });
      message.success('Review recorded. Only confirmed/rejected reviews enter calibration metrics.');
      await refresh();
    } catch (error: any) { message.error(error.message || 'Could not record review'); }
    finally { setSaving(undefined); }
  };
  return <Card title="Verified root-cause knowledge base" style={{ marginTop: 16 }} extra={<Button size="small" onClick={refresh}>Refresh</Button>}>
    <Alert type="info" showIcon message="Only explicit operator reviews are used as outcome labels. Inconclusive reviews are retained but excluded from Brier score and confirmation rate. At least 10 labeled outcomes per kind are required before calibration is marked measurable." style={{ marginBottom: 12 }} />
    {!!entries.length && <Table size="small" pagination={false} rowKey="kind" dataSource={entries} columns={[{ title: 'Root-cause kind', dataIndex: 'kind' }, { title: 'Reviews', dataIndex: 'review_count' }, { title: 'Confirmed', dataIndex: 'confirmed_count' }, { title: 'Rejected', dataIndex: 'rejected_count' }, { title: 'Mean confidence', dataIndex: 'mean_predicted_confidence', render: (v: number) => `${(v * 100).toFixed(1)}%` }, { title: 'Observed confirmation', dataIndex: 'observed_confirmation_rate', render: (v: number) => `${(v * 100).toFixed(1)}%` }, { title: 'Brier score', dataIndex: 'brier_score', render: (v: number, row: any) => row.confirmed_count + row.rejected_count ? v.toFixed(3) : '—' }, { title: 'Calibration', dataIndex: 'calibration_status', render: (v: string) => <Tag color={v === 'measurable' ? 'green' : 'default'}>{v}</Tag> }]} expandable={{ expandedRowRender: row => <Table size="small" pagination={false} rowKey="range" dataSource={row.calibration_bins ?? []} columns={[{ title: 'Confidence bucket', dataIndex: 'range' }, { title: 'Samples', dataIndex: 'count' }, { title: 'Mean prediction', dataIndex: 'mean_predicted_confidence', render: (v: number) => `${(v * 100).toFixed(1)}%` }, { title: 'Observed rate', dataIndex: 'observed_confirmation_rate', render: (v: number) => `${(v * 100).toFixed(1)}%` }, { title: 'Brier', dataIndex: 'brier_score', render: (v: number) => v.toFixed(3) }]} /> }} />}
    {!entries.length && <Text type="secondary">No reviewed root causes yet. Review a candidate below to start building the evidence base.</Text>}
    {!!rootCauses.length && <>
      <Divider />
      <Text strong>Review current candidates</Text>
      <Space direction="vertical" style={{ width: '100%', marginTop: 8 }}>
        {rootCauses.map(root => <Card size="small" key={root.id} title={root.title}>
          <Space direction="vertical" style={{ width: '100%' }}>
            <Space wrap><Text type="secondary">Predicted confidence: {(root.confidence * 100).toFixed(1)}%</Text><Text type="secondary">Kind: {root.kind}</Text></Space>
            <Select value={outcomes[root.id]} placeholder="Choose review outcome" onChange={value => setOutcomes(current => ({ ...current, [root.id]: value }))} style={{ width: 220 }} options={[{ value: 'confirmed', label: 'Confirmed by operator' }, { value: 'rejected', label: 'Rejected / false positive' }, { value: 'inconclusive', label: 'Inconclusive' }]} />
            <Input.TextArea rows={2} value={notes[root.id] || ''} onChange={event => setNotes(current => ({ ...current, [root.id]: event.target.value }))} placeholder="Review evidence, verification method and remaining uncertainty" />
            <Button size="small" type="primary" loading={saving === root.id} onClick={() => submit(root)}>Record review</Button>
          </Space>
        </Card>)}
      </Space>
    </>}
  </Card>;
}

export function DiagnosticsPanel({ clusterId }: { clusterId: number }) {
  const query = useDiagnostics(clusterId);
  const history = useDiagnosticsHistory(clusterId);
  const rulesQuery = useDiagnosticRules(clusterId);
  const catalogQuery = useDiagnosticRuleCatalog(clusterId);
  const queryClient = useQueryClient();
  const [ruleDraft, setRuleDraft] = useState<DiagnosticRuleConfig>({ cluster_id: clusterId, rules: {} });
  useEffect(() => { if (rulesQuery.data) setRuleDraft(rulesQuery.data); }, [rulesQuery.data]);
  useEffect(() => { if (query.data?.generated_at) queryClient.invalidateQueries({ queryKey: ['cluster', clusterId, 'diagnostics-history'] }); }, [query.data?.generated_at, clusterId, queryClient]);
  const report = query.data;
  const [severity, setSeverity] = useState('all');
  const [search, setSearch] = useState('');
  const [savingRules, setSavingRules] = useState(false);
  const rows = useMemo(() => (report?.findings ?? []).filter(item =>
    (severity === 'all' || item.severity === severity) &&
    `${item.title} ${item.code} ${item.summary} ${item.root_cause}`.toLowerCase().includes(search.toLowerCase())
  ), [report, severity, search]);
  const refresh = async () => { try { await query.refetch(); await queryClient.invalidateQueries({ queryKey: ['cluster', clusterId, 'diagnostics-history'] }); } catch (error: any) { message.error(error.message || 'Diagnostics failed'); } };
  const saveRules = async () => { setSavingRules(true); try { await api.saveDiagnosticRules(clusterId, ruleDraft); await queryClient.invalidateQueries({ queryKey: ['cluster', clusterId, 'diagnostic-rules'] }); message.success('Diagnostic rules saved'); } catch (error: any) { message.error(error.message || 'Could not save rules'); } finally { setSavingRules(false); } };
  const updateRule = (code: string, enabled: boolean, thresholds?: Record<string, number>) => setRuleDraft(current => ({ ...current, rules: { ...current.rules, [code]: { enabled, thresholds: thresholds ?? current.rules[code]?.thresholds } } }));
  const historyColumns = [
    { title: 'Run', dataIndex: 'id', width: 90, render: (value: number) => <Text code>#{value}</Text> },
    { title: 'Generated', dataIndex: 'generated_at', render: (value: string) => value ? new Date(value).toLocaleString() : '—' },
    { title: 'Findings', dataIndex: 'finding_count', width: 100 },
    { title: 'Critical', dataIndex: ['summary', 'critical'], width: 90, render: (value: number) => <Tag color="red">{value ?? 0}</Tag> },
    { title: 'Warning', dataIndex: ['summary', 'warning'], width: 90, render: (value: number) => <Tag color="orange">{value ?? 0}</Tag> },
  ];

  return <div className="diagnostics-page">
    <div className="diagnostics-toolbar"><div><Text type="secondary">Live cluster analysis · rule-based findings with allocation evidence</Text>{report?.generated_at && <div><Text type="secondary">Last analyzed {new Date(report.generated_at).toLocaleString()}</Text></div>}</div><Button icon={<ReloadOutlined />} loading={query.isFetching} onClick={refresh}>Refresh analysis</Button></div>
    {query.error && <Alert type="error" showIcon message="Diagnostics could not be loaded" description={(query.error as Error).message} action={<Button size="small" onClick={refresh}>Retry</Button>} />}
    <Tabs items={[
      { key: 'current', label: 'Current findings', children: <Spin spinning={query.isLoading}>
      {report && <>
        <div className="diagnostics-summary">
          <Card><Statistic title="Critical" value={report.summary?.critical ?? 0} valueStyle={{ color: '#cf1322' }} /></Card>
          <Card><Statistic title="Warnings" value={report.summary?.warning ?? 0} valueStyle={{ color: '#d48806' }} /></Card>
          <Card><Statistic title="Informational" value={report.summary?.info ?? 0} valueStyle={{ color: '#1677ff' }} /></Card>
          <Card><Statistic title="Total findings" value={report.findings?.length ?? 0} /></Card>
        </div>
        {!!report.collection_issues?.length && <Alert style={{ marginBottom: 16 }} type="warning" showIcon message={`${report.collection_issues.length} telemetry collection issue(s)`} description={<Space direction="vertical" size={4}>{report.collection_issues.map((issue, i) => <Text key={`${issue.source}-${i}`}><Text code>{issue.source}</Text> — {issue.message}</Text>)}</Space>} />}
        <RootCauseAnalysis report={report} clusterId={clusterId} onInterventionSaved={() => queryClient.invalidateQueries({ queryKey: ['cluster', clusterId, 'diagnostics'] })} />
        <RootCauseKnowledgeBase clusterId={clusterId} rootCauses={report.root_causes ?? []} />
        <Card title="Diagnostic findings" extra={<Space wrap><Input allowClear prefix={<SearchOutlined />} placeholder="Search findings" value={search} onChange={event => setSearch(event.target.value)} style={{ width: 210 }} /><Select value={severity} onChange={setSeverity} style={{ width: 145 }} options={[{ label: 'All severities', value: 'all' }, ...Object.entries(severityLabel).map(([value, label]) => ({ value, label }))]} /></Space>}>
          <Table<DiagnosticFinding> rowKey={(item) => item.id || `${item.code}-${item.title}`} dataSource={rows} pagination={{ pageSize: 10, showSizeChanger: true }} expandable={{ expandedRowRender: item => <Evidence finding={item} />, rowExpandable: () => true }} columns={[
            { title: 'Severity', dataIndex: 'severity', width: 120, render: (value: DiagnosticSeverity) => <Tag color={severityColor[value]}>{severityLabel[value] ?? value}</Tag> },
            { title: 'Finding', dataIndex: 'title', render: (value: string, item) => <Space direction="vertical" size={2}><Text strong>{value}</Text><Text type="secondary" code>{item.code}</Text><Paragraph type="secondary" style={{ margin: 0, maxWidth: 760 }}>{item.summary}</Paragraph></Space> },
            { title: 'Category', dataIndex: 'category', width: 140, render: (value: string) => <Tag>{value}</Tag> },
            { title: 'Evidence', dataIndex: 'evidence', width: 100, render: (value: unknown[]) => <Text type="secondary">{value?.length ?? 0} sources</Text> },
          ]} locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={report.findings?.length ? 'No findings match these filters' : 'No diagnostic findings. The cluster currently passes the enabled checks.'} /> }} />
        </Card>
      </>}
      {!query.isLoading && !report && !query.error && <Card><Empty description="Run Diagnostics to analyze this cluster"><Button type="primary" icon={<ThunderboltOutlined />} onClick={refresh}>Run diagnostics</Button></Empty></Card>}
    </Spin> },
    { key: 'history', label: `History (${history.data?.length ?? 0})`, children: <Card title="Saved diagnostic runs" extra={<Button onClick={() => history.refetch()} loading={history.isFetching}>Refresh history</Button>}><Table<DiagnosticRun> rowKey="id" size="middle" dataSource={history.data ?? []} columns={historyColumns as any} loading={history.isLoading} pagination={{ pageSize: 10 }} expandable={{ expandedRowRender: run => <div>{run.report?.findings?.length ? run.report.findings.map(item => <Card size="small" key={item.id} style={{ marginBottom: 8 }}><Space direction="vertical" size={2}><Space><Tag color={severityColor[item.severity]}>{severityLabel[item.severity]}</Tag><Text strong>{item.title}</Text><Text code type="secondary">{item.code}</Text></Space><Text>{item.summary}</Text><Text type="secondary">Root cause: {item.root_cause}</Text><Text>Action: {item.recommendation}</Text></Space></Card>) : <Empty description="No findings in this run" />}</div> }} locale={{ emptyText: <Empty description="No diagnostic runs saved yet. Run Diagnostics to create the first snapshot." /> }} /></Card> },
    { key: 'rules', label: 'Rule configuration', children: <Spin spinning={rulesQuery.isLoading || catalogQuery.isLoading}><Card title="Rule configuration" extra={<Button type="primary" onClick={saveRules} loading={savingRules || rulesQuery.isFetching}>Save configuration</Button>}><Alert type="info" showIcon message="Settings are stored per cluster and applied to subsequent diagnostic runs." style={{ marginBottom: 16 }} /><Space direction="vertical" style={{ width: '100%' }} size={12}>{(catalogQuery.data ?? []).map(rule => { const defaults = Object.fromEntries(rule.thresholds.map(field => [field.key, field.default])); const setting = ruleDraft.rules[rule.code] ?? { enabled: true, thresholds: defaults }; const thresholds: Record<string, number> = { ...defaults, ...(setting.thresholds ?? {}) }; return <Card key={rule.code} size="small" title={<Space><Text strong>{rule.title}</Text><Text code type="secondary">{rule.code}</Text></Space>} extra={<Switch checked={setting.enabled} onChange={enabled => updateRule(rule.code, enabled, thresholds)} checkedChildren="On" unCheckedChildren="Off" />}><Text type="secondary">{rule.description}</Text><div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, marginTop: 16 }}>{rule.thresholds.map(field => <div key={field.key}><Text type="secondary" style={{ display: 'block', marginBottom: 5 }}>{field.label}</Text><InputNumber min={field.minimum} max={field.maximum} step={field.step} value={thresholds[field.key]} disabled={!setting.enabled} onChange={value => updateRule(rule.code, setting.enabled, { ...(thresholds), [field.key]: Number(value ?? thresholds[field.key]) })} style={{ width: 220 }} /></div>)}</div></Card> })}</Space>{catalogQuery.error && <Alert type="error" message="Rule catalog could not be loaded" description={(catalogQuery.error as Error).message} />}</Card></Spin> }
    ]} />
  </div>;
}
