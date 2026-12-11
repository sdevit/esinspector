import React, { useState } from 'react';
import { Alert, Button, Card, Col, Empty, Progress, Row, Select, Space, Spin, Statistic, Tag, Typography, message } from 'antd';
import { ReloadOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import { usePerformance } from '../hooks/usePerformance';
import type { PerformanceFinding, PerformanceSample, PerformanceTrend } from '../types';

const { Text, Title } = Typography;
const severityColor = { critical: 'red', warning: 'orange', info: 'blue' } as const;
const ranges = [
  { label: 'Last 5 minutes', value: '5m', minutes: 5 },
  { label: 'Last 15 minutes', value: '15m', minutes: 15 },
  { label: 'Last 30 minutes', value: '30m', minutes: 30 },
  { label: 'Last 60 minutes', value: '60m', minutes: 60 },
];

function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value < 0) return 'Unavailable';
  if (value < 1024) return `${value} B`;
  const units = ['KiB', 'MiB', 'GiB', 'TiB'];
  let amount = value / 1024;
  let unit = units[0];
  for (let i = 1; amount >= 1024 && i < units.length; i++) {
    amount /= 1024;
    unit = units[i];
  }
  return `${amount.toFixed(1)} ${unit}`;
}

function sum(values: Record<string, number> | undefined): number {
  return Object.values(values ?? {}).reduce((total, value) => total + value, 0);
}

function Sparkline({ samples, field, max = 100 }: { samples: PerformanceSample[]; field: 'cpu_percent' | 'heap_used_percent'; max?: number }) {
  const points = samples.filter(sample => Number.isFinite(sample[field]) && sample[field] >= 0);
  if (!points.length) return <Text type="secondary">No telemetry</Text>;
  const values = points.map(sample => Math.max(0, Math.min(max, sample[field])));
  const high = Math.max(max, ...values);
  const coordinates = values.map((value, index) => {
    const x = values.length < 2 ? 120 : (index / (values.length - 1)) * 240;
    const y = 42 - (value / high) * 36;
    return `${x},${y}`;
  }).join(' ');
  return <svg viewBox="0 0 240 48" role="img" aria-label={`${field} trend`} style={{ width: '100%', height: 48, overflow: 'visible' }}>
    <line x1="0" y1="43" x2="240" y2="43" stroke="currentColor" opacity="0.12" />
    <polyline points={coordinates} fill="none" stroke="#1677ff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

function NodeCard({ trend }: { trend: PerformanceTrend }) {
  const latest = trend.samples[trend.samples.length - 1];
  if (!latest) return null;
  const cpu = latest.cpu_percent;
  const heap = latest.heap_used_percent;
  const queue = sum(latest.thread_pool_queue);
  const pools = Object.keys(latest.thread_pool_queue ?? {});
  return <Card className="performance-node-card" title={<Space wrap><Text strong>{trend.node_name || trend.node_id}</Text><Text type="secondary" code>{trend.node_id}</Text></Space>} extra={<Text type="secondary">{new Date(latest.observed_at).toLocaleTimeString()}</Text>}>
    <Row gutter={[20, 16]}>
      <Col xs={24} md={12}>
        <div className="performance-metric-heading"><Text type="secondary">CPU utilization</Text><Text strong>{cpu >= 0 ? `${cpu.toFixed(0)}%` : 'Unavailable'}</Text></div>
        <Sparkline samples={trend.samples} field="cpu_percent" />
        {cpu >= 0 && <Progress percent={Math.max(0, Math.min(100, cpu))} showInfo={false} size="small" status={cpu >= 90 ? 'exception' : cpu >= 75 ? 'active' : 'normal'} />}
      </Col>
      <Col xs={24} md={12}>
        <div className="performance-metric-heading"><Text type="secondary">JVM heap</Text><Text strong>{heap >= 0 ? `${heap.toFixed(0)}%` : 'Unavailable'}</Text></div>
        <Sparkline samples={trend.samples} field="heap_used_percent" />
        {heap >= 0 && <Progress percent={Math.max(0, Math.min(100, heap))} showInfo={false} size="small" status={heap >= 90 ? 'exception' : heap >= 80 ? 'active' : 'normal'} />}
        <Text type="secondary">{formatBytes(latest.heap_used_bytes)} / {formatBytes(latest.heap_max_bytes)}</Text>
      </Col>
      <Col xs={12} md={6}><Statistic title="Thread-pool queue" value={trend.thread_pool_available ? queue : '—'} /></Col>
      <Col xs={12} md={6}><Statistic title="Rejected tasks" value={trend.thread_pool_available ? trend.rejected_delta : '—'} /><Text type="secondary">{trend.thread_pool_available ? `${trend.counter_reset ? 'Counter reset/gap' : `${trend.rejected_per_second.toFixed(2)} per second`}` : 'Telemetry unavailable'}</Text></Col>
      <Col xs={12} md={6}><Statistic title="GC collections" value={trend.gc_available ? trend.gc_count_delta : '—'} /><Text type="secondary">{trend.gc_available ? `${(trend.gc_time_delta_millis / 1000).toFixed(1)}s total GC time` : 'Telemetry unavailable'}</Text></Col>
      <Col xs={12} md={6}><Statistic title="Filesystem read / write" value={trend.fs_io_available ? `${formatBytes(trend.fs_read_bytes_delta)} / ${formatBytes(trend.fs_write_bytes_delta)}` : '—'} valueStyle={{ fontSize: 15 }} /></Col>
    </Row>
    {trend.thread_pool_available && pools.length > 0 && <div style={{ marginTop: 16 }}><Text type="secondary">Thread pools</Text><Space wrap style={{ display: 'flex', marginTop: 6 }}>{pools.map(pool => <Tag key={pool}>{pool}: {latest.thread_pool_queue[pool] ?? 0} queued · {latest.thread_pool_active[pool] ?? 0} active · {latest.thread_pool_rejected[pool] ?? 0} rejected</Tag>)}</Space></div>}
  </Card>;
}

function FindingList({ findings }: { findings: PerformanceFinding[] }) {
  if (!findings.length) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No performance findings in the selected window." />;
  return <Space direction="vertical" style={{ width: '100%' }} size={10}>
    {findings.map((finding, index) => <Alert key={`${finding.code}-${finding.node_id}-${index}`} type={finding.severity === 'critical' ? 'error' : finding.severity === 'warning' ? 'warning' : 'info'} showIcon message={<Space wrap><Tag color={severityColor[finding.severity]}>{finding.severity.toUpperCase()}</Tag><Text strong>{finding.node_name || finding.node_id}</Text><Text type="secondary" code>{finding.code}</Text></Space>} description={<><div>{finding.summary}</div><Text type="secondary">{finding.recommendation}</Text></>} />)}
  </Space>;
}

export function PerformancePanel({ clusterId }: { clusterId: number }) {
  const [range, setRange] = useState('5m');
  const [collecting, setCollecting] = useState(false);
  const query = usePerformance(clusterId, range);
  const queryClient = useQueryClient();
  const response = query.data;
  const findings = response?.findings ?? [];
  const critical = findings.filter(item => item.severity === 'critical').length;
  const warnings = findings.filter(item => item.severity === 'warning').length;
  const latestSamples = (response?.trends ?? []).map(item => item.samples[item.samples.length - 1]).filter(Boolean);
  const cpuValues = latestSamples.map(item => item.cpu_percent).filter(value => value >= 0);
  const heapValues = latestSamples.map(item => item.heap_used_percent).filter(value => value >= 0);
  const collect = async () => {
    setCollecting(true);
    try {
      await api.collectPerformance(clusterId);
      await queryClient.invalidateQueries({ queryKey: ['cluster', clusterId, 'performance'] });
      message.success('Performance sample collected');
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Could not collect performance sample');
    } finally {
      setCollecting(false);
    }
  };

  return <div className="performance-page">
    <div className="performance-toolbar">
      <div><Text type="secondary">Background node telemetry · CPU, JVM, GC, thread pools and filesystem I/O</Text><div><Text type="secondary">Samples are collected every 10 seconds and retained for {response?.retention_minutes ?? 60} minutes.</Text></div></div>
      <Space wrap>
        <Select value={range} onChange={setRange} options={ranges.filter(item => item.minutes <= (response?.retention_minutes || 60)).map(item => ({ label: item.label, value: item.value }))} style={{ minWidth: 165 }} />
        <Button icon={<ReloadOutlined />} onClick={() => query.refetch()} loading={query.isFetching}>Refresh</Button>
        <Button type="primary" icon={<ThunderboltOutlined />} onClick={collect} loading={collecting}>Collect now</Button>
      </Space>
    </div>
    {query.error && <Alert type="error" showIcon message="Performance data could not be loaded" description={(query.error as Error).message} action={<Button size="small" onClick={() => query.refetch()}>Retry</Button>} />}
    <Spin spinning={query.isLoading}>
      {response && <>
        <Row gutter={[16, 16]} className="performance-summary">
          <Col xs={12} xl={6}><Card><Statistic title="Nodes sampled" value={response.trends.length} /></Card></Col>
          <Col xs={12} xl={6}><Card><Statistic title="Average CPU" value={cpuValues.length ? cpuValues.reduce((a, b) => a + b, 0) / cpuValues.length : 'Unavailable'} precision={cpuValues.length ? 1 : undefined} suffix={cpuValues.length ? '%' : undefined} /></Card></Col>
          <Col xs={12} xl={6}><Card><Statistic title="Average JVM heap" value={heapValues.length ? heapValues.reduce((a, b) => a + b, 0) / heapValues.length : 'Unavailable'} precision={heapValues.length ? 1 : undefined} suffix={heapValues.length ? '%' : undefined} /></Card></Col>
          <Col xs={12} xl={6}><Card><Statistic title="Critical / warnings" value={`${critical} / ${warnings}`} valueStyle={{ color: critical ? '#cf1322' : warnings ? '#d48806' : undefined }} /></Card></Col>
        </Row>
        <Card title="Performance findings" extra={<Text type="secondary">Updated {new Date(response.generated_at).toLocaleTimeString()}</Text>} style={{ marginBottom: 16 }}><FindingList findings={findings} /></Card>
        <div className="performance-section-heading"><Title level={4}>Node performance</Title><Text type="secondary">{response.trends.length} node(s) · {response.range} window · in-memory hot window {response.hot_window_minutes} min</Text></div>
        {response.trends.length ? <Row gutter={[16, 16]}>{response.trends.map((trend: PerformanceTrend) => <Col xs={24} key={trend.node_id}><NodeCard trend={trend} /></Col>)}</Row> : <Card><Empty description="No performance samples yet. The background collector will populate this view shortly."><Button type="primary" icon={<ThunderboltOutlined />} onClick={collect} loading={collecting}>Collect first sample</Button></Empty></Card>}
      </>}
      {!query.isLoading && !response && !query.error && <Card><Empty description="Performance telemetry is not available yet."><Button type="primary" onClick={collect} loading={collecting}>Collect now</Button></Empty></Card>}
    </Spin>
  </div>;
}
