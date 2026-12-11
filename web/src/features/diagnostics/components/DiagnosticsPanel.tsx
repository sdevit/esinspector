import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, Collapse, Descriptions, Empty, Input, InputNumber, Select, Space, Spin, Statistic, Switch, Table, Tabs, Tag, Typography, message } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import { ReloadOutlined, SearchOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { useDiagnostics } from '../hooks/useDiagnostics';
import type { DiagnosticFinding, DiagnosticSeverity, DiagnosticRuleConfig, DiagnosticRun, DiagnosticReport } from '../types';
import { useDiagnosticsHistory } from '../hooks/useDiagnosticsHistory';
import { useDiagnosticRules, useDiagnosticRuleCatalog } from '../hooks/useDiagnosticRules';
import { api } from '@/services/api';

const { Text, Paragraph } = Typography;
const severityColor: Record<DiagnosticSeverity, string> = { critical: 'red', warning: 'orange', info: 'blue' };
const severityLabel: Record<DiagnosticSeverity, string> = { critical: 'Critical', warning: 'Warning', info: 'Info' };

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

function RootCauseAnalysis({ report }: { report: DiagnosticReport }) {
  const rootCauses = report.root_causes ?? [];
  const recommendations = report.recommendations ?? [];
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
        </Card>;
      })}
    </Space>}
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
        <RootCauseAnalysis report={report} />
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
