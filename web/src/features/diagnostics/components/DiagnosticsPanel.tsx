import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, Collapse, Descriptions, Empty, Input, InputNumber, Select, Space, Spin, Statistic, Switch, Table, Tabs, Tag, Typography, message } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import { ReloadOutlined, SearchOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { useDiagnostics } from '../hooks/useDiagnostics';
import type { DiagnosticFinding, DiagnosticSeverity, DiagnosticRuleConfig, DiagnosticRun } from '../types';
import { useDiagnosticsHistory } from '../hooks/useDiagnosticsHistory';
import { useDiagnosticRules } from '../hooks/useDiagnosticRules';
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

export function DiagnosticsPanel({ clusterId }: { clusterId: number }) {
  const query = useDiagnostics(clusterId);
  const history = useDiagnosticsHistory(clusterId);
  const rulesQuery = useDiagnosticRules(clusterId);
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
  const defaultRules: Array<{ code: string; title: string; description: string; thresholds: Record<string, number>; fields: Array<{ key: string; label: string; max: number; step?: number }> }> = [
    { code: 'JVM_HEAP_PRESSURE', title: 'JVM heap pressure', description: 'Warn and alert on highest node heap usage.', thresholds: { warning_percent: 80, critical_percent: 90 }, fields: [{ key: 'warning_percent', label: 'Warning %', max: 100 }, { key: 'critical_percent', label: 'Critical %', max: 100 }] },
    { code: 'INDEX_DELETED_DOCS_HIGH', title: 'Deleted documents', description: 'Detect large deleted-document counts and ratios.', thresholds: { minimum_deleted_docs: 100000, ratio: 0.2 }, fields: [{ key: 'minimum_deleted_docs', label: 'Minimum deleted docs', max: 100000000000 }, { key: 'ratio', label: 'Ratio (0–1)', max: 1, step: 0.01 }] },
    { code: 'INDEX_PRIMARY_SHARD_LARGE', title: 'Large primary shards', description: 'Flag indices whose average primary shard exceeds this size.', thresholds: { warning_bytes: 53687091200 }, fields: [{ key: 'warning_bytes', label: 'Warning threshold (bytes)', max: 1099511627776 }] },
    { code: 'CLUSTER_HEALTH_RED', title: 'Cluster RED health', description: 'Detect unavailable primary shards and RED cluster health.', thresholds: {}, fields: [] },
    { code: 'CLUSTER_HEALTH_YELLOW', title: 'Cluster YELLOW health', description: 'Detect replica allocation problems and YELLOW cluster health.', thresholds: {}, fields: [] },
    { code: 'SHARDS_UNASSIGNED', title: 'Unassigned shards', description: 'Detect unassigned primary and replica shards.', thresholds: {}, fields: [] },
    { code: 'THREAD_POOL_REJECTIONS', title: 'Thread-pool rejections', description: 'Detect cumulative thread-pool task rejections.', thresholds: {}, fields: [] },
    { code: 'PERFORMANCE_NODE_CPU_HIGH', title: 'Node CPU critical', description: 'Detect nodes with sustained high CPU utilization.', thresholds: {}, fields: [] },
    { code: 'PERFORMANCE_NODE_CPU_ELEVATED', title: 'Node CPU elevated', description: 'Detect nodes with elevated CPU utilization.', thresholds: {}, fields: [] },
    { code: 'PERFORMANCE_JVM_HEAP_HIGH', title: 'Performance JVM heap pressure', description: 'Detect high heap usage using sampled telemetry.', thresholds: {}, fields: [] },
    { code: 'PERFORMANCE_THREAD_POOL_CONGESTION', title: 'Thread-pool congestion', description: 'Detect queued work and rejected-task rate from sample deltas.', thresholds: {}, fields: [] },
    { code: 'PERFORMANCE_GC_PRESSURE', title: 'GC pressure', description: 'Detect elevated GC time over the recent sample window.', thresholds: {}, fields: [] },
    { code: 'SHARD_PLACEMENT_SKEW', title: 'Shard placement skew', description: 'Detect uneven shard distribution across data nodes.', thresholds: {}, fields: [] },
    { code: 'INDEX_WITHOUT_REPLICAS', title: 'Indices without replicas', description: 'Detect open indices with no replica copies.', thresholds: {}, fields: [] },
    { code: 'INSPECTION_HISTORY_CONTEXT', title: 'Inspection history context', description: 'Include previous inspection context in diagnostic findings.', thresholds: {}, fields: [] },
    { code: 'INDEX_PRIMARY_SHARD_SMALL', title: 'Small primary shards', description: 'Detect indices with many documents spread across small shards.', thresholds: {}, fields: [] },
  ];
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
    { key: 'rules', label: 'Rule configuration', children: <Spin spinning={rulesQuery.isLoading}><Card title="Rule configuration" extra={<Button type="primary" onClick={saveRules} loading={savingRules || rulesQuery.isFetching}>Save configuration</Button>}><Alert type="info" showIcon message="Settings are stored per cluster and applied to subsequent diagnostic runs." style={{ marginBottom: 16 }} /><Space direction="vertical" style={{ width: '100%' }} size={12}>{defaultRules.map(rule => { const setting = ruleDraft.rules[rule.code] ?? { enabled: true, thresholds: rule.thresholds }; const thresholds: Record<string, number> = setting.thresholds ?? rule.thresholds; return <Card key={rule.code} size="small" title={<Space><Text strong>{rule.title}</Text><Text code type="secondary">{rule.code}</Text></Space>} extra={<Switch checked={setting.enabled} onChange={enabled => updateRule(rule.code, enabled, thresholds)} checkedChildren="On" unCheckedChildren="Off" />}><Text type="secondary">{rule.description}</Text><div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, marginTop: 16 }}>{rule.fields.map(field => <div key={field.key}><Text type="secondary" style={{ display: 'block', marginBottom: 5 }}>{field.label}</Text><InputNumber min={0.000001} max={field.max} step={field.step ?? 1} value={thresholds[field.key]} disabled={!setting.enabled} onChange={value => updateRule(rule.code, setting.enabled, { ...(thresholds), [field.key]: Number(value ?? thresholds[field.key]) })} style={{ width: 220 }} /></div>)}</div></Card> })}</Space></Card></Spin> }
    ]} />
  </div>;
}
