import React, { useMemo, useState } from 'react';
import { Alert, Button, Card, Col, Empty, Row, Space, Statistic, Table, Tag, Typography, Upload, message } from 'antd';
import { CloudDownloadOutlined, FileSearchOutlined, InboxOutlined, DeleteOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/services/api';
import type { Cluster } from '@/services/api';
import { formatBytes, formatNumber } from '@/shared/lib/format';
import { analyzeGCLog, type GCAnalysis } from '../lib/gc-parser';
import './offline-analysis.less';
import { useGCAnalysisStore } from '@/shared/store/gc-analysis';

const { Text, Title, Paragraph } = Typography;
const MAX_GC_LOG_BYTES = 50 * 1024 * 1024;
const MAX_DECOMPRESSED_GC_LOG_BYTES = 64 * 1024 * 1024;

async function readGCLogFile(file: File): Promise<string> {
  if (!file.name.toLowerCase().endsWith('.gz')) return file.text();
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser does not support gzip decompression; decompress the file before importing.');
  const reader = file.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_DECOMPRESSED_GC_LOG_BYTES) { await reader.cancel(); throw new Error('Decompressed log exceeds the 64 MiB safety limit.'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const merged = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(merged);
}

export function OfflineAnalysisPanel({ cluster }: { cluster: Cluster }) {
  const storedGCCluster = useGCAnalysisStore(state => state.clusterId);
  const storedGCAnalyses = useGCAnalysisStore(state => state.analyses);
  const setGCAnalyses = useGCAnalysisStore(state => state.setAnalyses);
  const gcAnalyses = storedGCCluster === cluster.id ? storedGCAnalyses : [];
  const [exporting, setExporting] = useState(false);
  const overviewQuery = useQuery({ queryKey: ['cluster', cluster.id, 'overview'], queryFn: () => api.overview(cluster.id) });
  const indicesQuery = useQuery({ queryKey: ['cluster', cluster.id, 'indices'], queryFn: () => api.indices(cluster.id) });
  const explorerQuery = useQuery({ queryKey: ['cluster', cluster.id, 'explorer'], queryFn: () => api.explorer(cluster.id) });
  const nodesQuery = useQuery({ queryKey: ['cluster', cluster.id, 'nodes'], queryFn: () => api.nodes(cluster.id) });
  const performanceQuery = useQuery({ queryKey: ['cluster', cluster.id, 'performance', '60m'], queryFn: () => api.performance(cluster.id, '60m') });
  const diagnosticHistoryQuery = useQuery({ queryKey: ['cluster', cluster.id, 'diagnostics-history'], queryFn: () => api.diagnosticHistory(cluster.id) });
  const interventionsQuery = useQuery({ queryKey: ['cluster', cluster.id, 'diagnostics', 'interventions'], queryFn: () => api.diagnosticInterventions(cluster.id) });
  const reviewsQuery = useQuery({ queryKey: ['cluster', cluster.id, 'diagnostics', 'root-cause-reviews'], queryFn: () => api.diagnosticRootCauseReviews(cluster.id) });
  const historyQuery = useQuery({ queryKey: ['cluster', cluster.id, 'inspections'], queryFn: () => api.history(cluster.id) });
  const readyCount = [overviewQuery, indicesQuery, explorerQuery, nodesQuery, performanceQuery, diagnosticHistoryQuery, interventionsQuery, reviewsQuery, historyQuery].filter(query => query.isSuccess).length;
  const failedSources = [overviewQuery, indicesQuery, explorerQuery, nodesQuery, performanceQuery, diagnosticHistoryQuery, interventionsQuery, reviewsQuery, historyQuery].filter(query => query.isError).length;
  const totalGCEvents = gcAnalyses.reduce((sum, item) => sum + item.parsed_events, 0);
  const gcSummary = useMemo(() => gcAnalyses.reduce((summary, item) => ({
    full: summary.full + item.summary.full_count,
    pauses: summary.pauses + item.summary.total_pause_ms,
    max: Math.max(summary.max, item.summary.max_pause_ms),
  }), { full: 0, pauses: 0, max: 0 }), [gcAnalyses]);

  const importLog = async (file: File) => {
    if (file.size > MAX_GC_LOG_BYTES) {
      message.error(`${file.name} exceeds the 50 MiB per-file limit`);
      return Upload.LIST_IGNORE;
    }
    try {
      const content = await readGCLogFile(file);
      const result = analyzeGCLog(content, file.name);
      setGCAnalyses(cluster.id, current => {
        const duplicateCount = current.filter(item => item.file_name === file.name || item.file_name.startsWith(`${file.name} (`)).length;
        const displayName = duplicateCount ? `${file.name} (${duplicateCount + 1})` : file.name;
        return [...current, { ...result, file_name: displayName }];
      });
      message.success(`${file.name}: parsed ${result.parsed_events.toLocaleString()} GC events`);
    } catch (error) {
      message.error(`Could not parse ${file.name}: ${error instanceof Error ? error.message : 'unknown error'}`);
    }
    return Upload.LIST_IGNORE;
  };

  const exportBundle = async () => {
    setExporting(true);
    try {
      const bundle = {
        format: 'esinspector-ai-analysis',
        schema_version: '1.1.0',
        exported_at: new Date().toISOString(),
        cluster: { name: cluster.name, version: cluster.version, distribution: cluster.distribution },
        collection: {
          sources: {
            overview: overviewQuery.data ?? null,
            indices: indicesQuery.data ?? null,
            cluster_topology: explorerQuery.data ?? null,
            nodes: nodesQuery.data ?? null,
            performance: performanceQuery.data ?? null,
            latest_diagnostics: diagnosticHistoryQuery.data?.[0]?.report ?? null,
            diagnostic_history: diagnosticHistoryQuery.data ?? null,
            diagnostic_interventions: interventionsQuery.data ?? null,
            root_cause_reviews: reviewsQuery.data ?? null,
            inspection_history: historyQuery.data ?? null,
          },
          source_errors: {
            overview: overviewQuery.error instanceof Error ? overviewQuery.error.message : null,
            indices: indicesQuery.error instanceof Error ? indicesQuery.error.message : null,
            cluster_topology: explorerQuery.error instanceof Error ? explorerQuery.error.message : null,
            nodes: nodesQuery.error instanceof Error ? nodesQuery.error.message : null,
            performance: performanceQuery.error instanceof Error ? performanceQuery.error.message : null,
            latest_diagnostics: diagnosticHistoryQuery.error instanceof Error ? diagnosticHistoryQuery.error.message : null,
            diagnostic_interventions: interventionsQuery.error instanceof Error ? interventionsQuery.error.message : null,
            root_cause_reviews: reviewsQuery.error instanceof Error ? reviewsQuery.error.message : null,
            inspection_history: historyQuery.error instanceof Error ? historyQuery.error.message : null,
          },
          source_status: {
            overview: overviewQuery.isSuccess ? 'available' : overviewQuery.isError ? 'failed' : 'unavailable',
            indices: indicesQuery.isSuccess ? 'available' : indicesQuery.isError ? 'failed' : 'unavailable',
            cluster_topology: explorerQuery.isSuccess ? 'available' : explorerQuery.isError ? 'failed' : 'unavailable',
            nodes: nodesQuery.isSuccess ? 'available' : nodesQuery.isError ? 'failed' : 'unavailable',
            performance: performanceQuery.isSuccess ? 'available' : performanceQuery.isError ? 'failed' : 'unavailable',
            latest_diagnostics: diagnosticHistoryQuery.isSuccess ? 'available' : diagnosticHistoryQuery.isError ? 'failed' : 'unavailable',
            diagnostic_interventions: interventionsQuery.isSuccess ? 'available' : interventionsQuery.isError ? 'failed' : 'unavailable',
            root_cause_reviews: reviewsQuery.isSuccess ? 'available' : reviewsQuery.isError ? 'failed' : 'unavailable',
            inspection_history: historyQuery.isSuccess ? 'available' : historyQuery.isError ? 'failed' : 'unavailable',
          },
        },
        imported_gc_logs: gcAnalyses,
        ai_analysis_guide: {
          role: 'You are an Elasticsearch/OpenSearch/Easysearch SRE. Analyze this offline evidence package and distinguish observations, hypotheses, and confirmed causes.',
          instructions: [
            'Start with cluster distribution/version, health, node/index/shard topology and collection time windows.',
            'Use node and shard placement data to identify hot nodes, uneven shard distribution and unassigned copies.',
            'Correlate timestamped GC pauses with node-level CPU, sampled JVM heap occupancy, GC counters, search/indexing interval-average service time, thread-pool queues/rejections and diagnostic evidence. Verify node identity and time zone before interpreting alignment.',
            'Compare timestamps and node identities before correlating events. Do not infer causality from temporal coincidence alone.',
            'Call out missing, failed, stale, truncated or incomparable data. Do not treat missing data as zero.',
            'For every suspected root cause, provide supporting evidence, contradictory evidence, confidence and validation steps.',
            'Prioritize low-risk actions and state operational risks. Never recommend changing heap sizing without workload and allocation evidence.',
          ],
          data_dictionary: {
            cluster: 'Non-secret cluster identity and software metadata.',
            'collection.sources.overview': 'Cluster health, node/shard counts, document totals and aggregate storage.',
            'collection.sources.nodes': 'Node inventory and roles.',
            'collection.sources.cluster_topology': 'Shard placement, node topology and cluster settings.',
            'collection.sources.indices': 'Per-index health, document counts, shard counts and store byte sizes.',
            'collection.sources.performance': 'Time-series node CPU, heap, GC counters, thread-pool and filesystem metrics, plus search/indexing operation counters and interval-average service time derived from adjacent counter samples.',
            'collection.sources.latest_diagnostics': 'Most recent persisted diagnostic report; reading it does not trigger a new cluster inspection.',
            'collection.sources.diagnostic_history': 'Persisted diagnostic report history, newest first.',
            'collection.sources.diagnostic_interventions': 'Recorded remediation actions and control/confounder metadata.',
            'collection.sources.root_cause_reviews': 'Human confirmed, rejected or inconclusive root-cause reviews.',
            'collection.sources.inspection_history': 'Historical inspection reports, if retained.',
            imported_gc_logs: 'Per-file parsed GC events, line numbers, timestamps or JVM uptime, heap before/after/capacity, pause duration, event classification and summary statistics.',
          },
          data_notes: [
            'Cluster credentials and connection endpoint are intentionally excluded.',
            'The package still contains internal node/index names, node addresses, shard topology, operational metrics and human review notes. Review it before sharing with an external AI service.',
            'Performance samples are bounded by the exported 60-minute query window and local retention settings.',
            'GC pause summaries are derived from imported text logs; parser coverage depends on JVM log format.',
            'This package is a point-in-time export and does not update automatically.',
            'Export reads persisted diagnostic history and does not trigger a new diagnostics run.',
            'Root-cause reviews and interventions are included as separate records for auditability.',
          ],
        },
      };
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `esinspector-${cluster.name.replace(/[^a-zA-Z0-9._-]+/g, '-')}-analysis-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      message.success('AI analysis package exported');
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  const eventRows = gcAnalyses.flatMap(analysis => analysis.events.filter(event => event.pause_ms !== undefined).map((event, index) => ({
    key: `${analysis.file_name}-${event.line}-${index}`, file: analysis.file_name, ...event,
  }))).sort((a, b) => (b.pause_ms || 0) - (a.pause_ms || 0)).slice(0, 100);

  return <div className="offline-analysis-page">
    <div className="page-heading"><div><Title level={3}>Offline Analysis</Title><Text type="secondary">Export cluster evidence for AI-assisted investigation, or import JVM GC logs for local analysis.</Text></div><Button type="primary" icon={<CloudDownloadOutlined />} loading={exporting} onClick={exportBundle} disabled={[overviewQuery, indicesQuery, explorerQuery, nodesQuery, performanceQuery, diagnosticHistoryQuery, interventionsQuery, reviewsQuery, historyQuery].some(query => query.isLoading)}>Export AI analysis package</Button></div>
    <Alert type="info" showIcon message="Designed for disconnected environments" description="The export is a self-contained JSON evidence package with an AI analysis guide. Credentials and connection endpoints are excluded, but internal node/index names, addresses, topology and review notes remain; review the package before sharing it externally." style={{ marginBottom: 16 }} />
    <Card title="Cluster evidence" extra={<Tag color={failedSources ? 'warning' : readyCount === 9 ? 'success' : 'processing'}>{readyCount}/9 sources ready</Tag>}>
      <Row gutter={[12, 12]}>
        <Col xs={12} md={6}><Statistic title="Indices" value={indicesQuery.data?.length ?? '—'} /></Col>
        <Col xs={12} md={6}><Statistic title="Cluster nodes" value={nodesQuery.data?.length ?? '—'} /></Col>
        <Col xs={12} md={6}><Statistic title="Performance nodes" value={performanceQuery.data?.trends.length ?? '—'} /></Col>
        <Col xs={12} md={6}><Statistic title="Diagnostic findings" value={diagnosticHistoryQuery.data?.[0]?.finding_count ?? '—'} /></Col>
        <Col xs={12} md={6}><Statistic title="Inspection history" value={historyQuery.data?.length ?? '—'} /></Col>
      </Row>
      <Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>Included sources: cluster overview, node inventory, cluster topology and shard placement, index inventory and sizes, up to 60 minutes of retained performance samples, latest diagnostic report, inspection history and imported GC log analyses. Failed sources are explicitly marked in the export instead of being silently treated as empty data.</Paragraph>
      {failedSources > 0 && <Alert type="warning" showIcon style={{ marginTop: 12 }} message={`${failedSources} evidence source(s) could not be loaded`} description="You can still export the available data. The package records each source's availability status." />}
    </Card>

    <Card title={<Space><FileSearchOutlined />Import and analyze JVM GC logs</Space>} style={{ marginTop: 16 }}>
      <Upload.Dragger accept=".log,.txt,.gc,.gz" multiple showUploadList={false} beforeUpload={importLog}>
        <p className="ant-upload-drag-icon"><InboxOutlined /></p>
        <p className="ant-upload-text">Click or drag GC log files here</p>
        <p className="ant-upload-hint">Supports HotSpot unified logging (JDK 9+), legacy GC pause formats and gzip-compressed logs. Multiple files supported; maximum 50 MiB compressed / 64 MiB expanded per file. Files are parsed locally and are not uploaded.</p>
      </Upload.Dragger>
      {gcAnalyses.length > 0 && <>
        <Row gutter={[12, 12]} style={{ marginTop: 16 }}>
          <Col xs={12} md={6}><Card size="small"><Statistic title="GC events" value={formatNumber(totalGCEvents)} /></Card></Col>
          <Col xs={12} md={6}><Card size="small"><Statistic title="Full GC" value={gcSummary.full} valueStyle={{ color: gcSummary.full ? '#cf1322' : undefined }} /></Card></Col>
          <Col xs={12} md={6}><Card size="small"><Statistic title="Total pause time" value={(gcSummary.pauses / 1000).toFixed(2)} suffix="s" /></Card></Col>
          <Col xs={12} md={6}><Card size="small"><Statistic title="Longest pause" value={gcSummary.max.toFixed(1)} suffix="ms" valueStyle={{ color: gcSummary.max > 1000 ? '#cf1322' : undefined }} /></Card></Col>
        </Row>
        <div style={{ marginTop: 16 }}>
          {gcAnalyses.map(analysis => <Card size="small" key={analysis.file_name} style={{ marginBottom: 8 }} title={<Space wrap><Text strong>{analysis.file_name}</Text><Tag>{formatBytes(analysis.file_size_bytes)}</Tag><Tag color="blue">{formatNumber(analysis.parsed_events)} events</Tag></Space>} extra={<Button type="text" danger icon={<DeleteOutlined />} onClick={() => setGCAnalyses(cluster.id, current => current.filter(item => item.file_name !== analysis.file_name))}>Remove</Button>}>
            <Row gutter={[12, 8]}><Col xs={12} md={6}>Young GC: <Text strong>{analysis.summary.young_count}</Text></Col><Col xs={12} md={6}>Mixed GC: <Text strong>{analysis.summary.mixed_count}</Text></Col><Col xs={12} md={6}>Full GC: <Text strong>{analysis.summary.full_count}</Text></Col><Col xs={12} md={6}>Concurrent: <Text strong>{analysis.summary.concurrent_count}</Text></Col><Col xs={12} md={6}>Average pause: <Text strong>{analysis.summary.average_pause_ms.toFixed(2)} ms</Text></Col><Col xs={12} md={6}>P95 / P99: <Text strong>{analysis.summary.p95_pause_ms.toFixed(1)} / {analysis.summary.p99_pause_ms.toFixed(1)} ms</Text></Col><Col xs={12} md={6}>Over 200 ms: <Text strong>{analysis.summary.pauses_over_200ms}</Text></Col><Col xs={12} md={6}>Over 1 s: <Text strong>{analysis.summary.pauses_over_1s}</Text></Col><Col xs={12} md={6}>Reclaimed: <Text strong>{formatBytes(analysis.summary.total_reclaimed_bytes)}</Text></Col><Col xs={12} md={6}>Est. allocation: <Text strong>{analysis.summary.estimated_allocation_rate_bytes_per_sec > 0 ? `${formatBytes(analysis.summary.estimated_allocation_rate_bytes_per_sec)}/s` : '—'}</Text></Col><Col xs={12} md={6}>Peak allocation: <Text strong>{analysis.summary.peak_allocation_rate_bytes_per_sec > 0 ? `${formatBytes(analysis.summary.peak_allocation_rate_bytes_per_sec)}/s` : '—'}</Text></Col></Row>
            {analysis.warnings.map(warning => <Alert key={warning} type="warning" showIcon message={warning} style={{ marginTop: 8 }} />)}
          </Card>)}
        </div>
        <Card size="small" title="Longest GC pauses · top 100 of retained events" style={{ marginTop: 12 }}>
          <Table size="small" rowKey="key" dataSource={eventRows} pagination={{ pageSize: 10 }} scroll={{ x: true }} columns={[
            { title: 'File', dataIndex: 'file', ellipsis: true }, { title: 'Line', dataIndex: 'line', width: 75 },
            { title: 'Type', dataIndex: 'kind', width: 100, render: (value: string) => <Tag color={value === 'full' ? 'red' : value === 'young' ? 'blue' : 'default'}>{value}</Tag> },
            { title: 'Pause', dataIndex: 'pause_ms', align: 'right', width: 110, render: (value: number) => `${value.toFixed(2)} ms` },
            { title: 'Heap before → after', width: 180, render: (_: unknown, row: GCAnalysis['events'][number]) => row.heap_before_bytes !== undefined ? `${formatBytes(row.heap_before_bytes)} → ${formatBytes(row.heap_after_bytes || 0)}` : '—' },
            { title: 'Timestamp / uptime', width: 190, render: (_: unknown, row: GCAnalysis['events'][number]) => row.timestamp || (row.uptime_seconds !== undefined ? `${row.uptime_seconds}s` : '—') },
            { title: 'Cause', dataIndex: 'cause', ellipsis: true },
          ]} />
        </Card>
      </>}
      {!gcAnalyses.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No GC logs imported yet" style={{ marginTop: 16 }} />}
    </Card>
    <Card size="small" title="Offline workflow" style={{ marginTop: 16 }}>
      <ol style={{ marginBottom: 0, paddingLeft: 20 }}>
        <li>Load cluster evidence while connected, then export the AI analysis package.</li>
        <li>Import the JVM GC log files from the affected data nodes; filenames should identify their source node where possible.</li>
        <li>Export again to include parsed GC events, summaries and raw event lines.</li>
        <li>Move the JSON package to the offline AI environment and ask it to follow the embedded analysis guide.</li>
      </ol>
    </Card>
  </div>;
}
