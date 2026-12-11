import React, { useMemo, useState } from 'react';
import { Alert, Button, Card, Collapse, Descriptions, Empty, Input, Select, Space, Spin, Statistic, Table, Tag, Typography, message } from 'antd';
import { ReloadOutlined, SearchOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { useDiagnostics } from '../hooks/useDiagnostics';
import type { DiagnosticFinding, DiagnosticSeverity } from '../types';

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
  const report = query.data;
  const [severity, setSeverity] = useState('all');
  const [search, setSearch] = useState('');
  const rows = useMemo(() => (report?.findings ?? []).filter(item =>
    (severity === 'all' || item.severity === severity) &&
    `${item.title} ${item.code} ${item.summary} ${item.root_cause}`.toLowerCase().includes(search.toLowerCase())
  ), [report, severity, search]);
  const refresh = async () => { try { await query.refetch(); } catch (error: any) { message.error(error.message || 'Diagnostics failed'); } };

  return <div className="diagnostics-page">
    <div className="diagnostics-toolbar"><div><Text type="secondary">Live cluster analysis · rule-based findings with allocation evidence</Text>{report?.generated_at && <div><Text type="secondary">Last analyzed {new Date(report.generated_at).toLocaleString()}</Text></div>}</div><Button icon={<ReloadOutlined />} loading={query.isFetching} onClick={refresh}>Refresh analysis</Button></div>
    {query.error && <Alert type="error" showIcon message="Diagnostics could not be loaded" description={(query.error as Error).message} action={<Button size="small" onClick={refresh}>Retry</Button>} />}
    <Spin spinning={query.isLoading}>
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
    </Spin>
  </div>;
}
