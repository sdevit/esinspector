import React, { useMemo, useState } from 'react';
import { Alert, Button, Card, Col, Empty, Progress, Row, Select, Space, Spin, Statistic, Table, Tag, Typography, message } from 'antd';
import { ReloadOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import { usePerformance } from '../hooks/usePerformance';
import type { PerformanceFinding, PerformanceSample, PerformanceTrend } from '../types';
import { useGCAnalysisStore } from '@/shared/store/gc-analysis';
import type { GCEvent } from '@/features/offline-analysis/lib/gc-parser';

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
      <Col xs={12} md={6}><Statistic title="Search avg service time" value={trend.search_query_count_delta > 0 ? trend.search_avg_latency_millis : '—'} precision={trend.search_query_count_delta > 0 ? 2 : undefined} suffix={trend.search_query_count_delta > 0 ? 'ms/op' : undefined}/><Text type="secondary">{trend.search_query_count_delta.toLocaleString()} queries</Text></Col>
      <Col xs={12} md={6}><Statistic title="Indexing avg service time" value={trend.indexing_count_delta > 0 ? trend.indexing_avg_latency_millis : '—'} precision={trend.indexing_count_delta > 0 ? 2 : undefined} suffix={trend.indexing_count_delta > 0 ? 'ms/op' : undefined}/><Text type="secondary">{trend.indexing_count_delta.toLocaleString()} operations</Text></Col>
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


function sampleSearchLatency(trend: PerformanceTrend | undefined, sample: PerformanceSample): number | undefined {
 if (!trend) return undefined;
 const index = trend.samples.findIndex(item => item.observed_at === sample.observed_at);
 if (index <= 0) return undefined;
 const previous = trend.samples[index - 1];
 let count = 0; let time = 0;
 for (const [key, before] of Object.entries(previous.search_query_total || {})) {
  const afterCount = sample.search_query_total?.[key];
  const beforeTime = previous.search_query_time_millis?.[key];
  const afterTime = sample.search_query_time_millis?.[key];
  if (afterCount === undefined || beforeTime === undefined || afterTime === undefined || afterCount < before || afterTime < beforeTime) continue;
  count += afterCount - before; time += afterTime - beforeTime;
 }
 return count > 0 ? time / count : undefined;
}

function GCCorrelation({ trends, clusterId }: { trends: PerformanceTrend[]; clusterId: number }) {
 const storedClusterId = useGCAnalysisStore(state => state.clusterId);
 const storedAnalyses = useGCAnalysisStore(state => state.analyses);
 const analyses = storedClusterId === clusterId ? storedAnalyses : [];
 const correlations = useMemo(() => analyses.map(file => {
  const fileKey = file.file_name.toLowerCase();
  const node = trends.find(item => fileKey.includes(item.node_name.toLowerCase()) || fileKey.includes(item.node_id.toLowerCase()));
  const timed = file.events.filter(event => event.timestamp && Number.isFinite(Date.parse(event.timestamp)) && event.pause_ms !== undefined);
  const matched = timed.map(event => {
   const at = Date.parse(event.timestamp!);
   const nearest = node?.samples.reduce<{sample:PerformanceSample; distance:number}|undefined>((best, sample) => {
    const distance = Math.abs(Date.parse(sample.observed_at) - at);
    return Number.isFinite(distance) && (!best || distance < best.distance) ? {sample,distance} : best;
   }, undefined);
   return {event, nearest: nearest && nearest.distance <= 30000 ? nearest.sample : undefined, distance: nearest?.distance};
  });
  const aligned = matched.filter(item => item.nearest);
  const pauseTotal = timed.reduce((sum, event) => sum + (event.pause_ms || 0), 0);
  const start = timed.length ? Math.min(...timed.map(event => Date.parse(event.timestamp!))) : 0;
  const end = timed.length ? Math.max(...timed.map(event => Date.parse(event.timestamp!))) : 0;
  const duration = end > start ? end - start : 0;
  return {file,node,trend: node, timed,matched,aligned,pauseTotal,overhead:duration > 0 ? pauseTotal / duration * 100 : undefined};
 }), [analyses,trends]);
 if (!analyses.length) return null;
 const allMatched = correlations.reduce((sum,item)=>sum+item.aligned.length,0);
 const allTimed = correlations.reduce((sum,item)=>sum+item.timed.length,0);
 const rows = correlations.flatMap(item => item.matched.filter(row=>row.nearest).map((row,index)=>({key:`${item.file.file_name}-${row.event.line}-${index}`,file:item.file.file_name,node:item.node?.node_name || item.node?.node_id || 'Unmatched',trend:item.trend,event:row.event,sample:row.nearest!,searchLatency:sampleSearchLatency(item.trend,row.nearest!)}))).sort((a,b)=>Date.parse(a.event.timestamp||'')-Date.parse(b.event.timestamp||''));
 return <Card title="GC ↔ Performance correlation" extra={<Tag color={allMatched ? 'success' : 'warning'}>{allMatched}/{allTimed} events aligned</Tag>}>
  <Alert type="info" showIcon message="Correlation uses wall-clock timestamps and node identity" description="GC events are aligned to the nearest performance sample within ±30 seconds. JVM uptime-only events are not assigned fabricated wall-clock times. GC overhead is estimated over the timestamp span in each imported file; it is not a continuous duty-cycle measurement when logs are incomplete. Search service time is derived from adjacent counter samples and represents an interval average, not a per-request latency sample or p95/p99." style={{marginBottom:14}}/>
  <Row gutter={[12,12]}>{correlations.map(item=><Col xs={24} xl={12} key={item.file.file_name}><Card size="small" title={item.file.file_name} extra={<Tag>{item.node?.node_name || 'Node not identified'}</Tag>}><Row gutter={12}><Col span={8}><Statistic title="Timed pauses" value={item.timed.length}/></Col><Col span={8}><Statistic title="Aligned" value={item.aligned.length}/></Col><Col span={8}><Statistic title="GC overhead" value={item.overhead === undefined ? '—' : item.overhead} precision={item.overhead === undefined ? undefined : 2} suffix={item.overhead === undefined ? '' : '%'}/></Col><Col span={12}><Statistic title="Estimated allocation" value={item.file.summary.estimated_allocation_rate_bytes_per_sec > 0 ? formatBytes(item.file.summary.estimated_allocation_rate_bytes_per_sec) : '—'} suffix={item.file.summary.estimated_allocation_rate_bytes_per_sec > 0 ? '/s' : undefined}/></Col><Col span={12}><Statistic title="Peak allocation" value={item.file.summary.peak_allocation_rate_bytes_per_sec > 0 ? formatBytes(item.file.summary.peak_allocation_rate_bytes_per_sec) : '—'} suffix={item.file.summary.peak_allocation_rate_bytes_per_sec > 0 ? '/s' : undefined}/></Col></Row><Text type="secondary">{item.aligned.filter(row=>row.nearest!.heap_used_percent >= 80).length} aligned pauses occurred while sampled heap occupancy was ≥80%. {item.file.summary.full_count} Full GC events in file.</Text>
  {item.timed.length > 0 && <div style={{marginTop:12}}><Text type="secondary">GC pause timeline · time position / pause duration</Text><svg viewBox="0 0 600 58" role="img" aria-label={`GC pause timeline for ${item.file.file_name}`} style={{width:'100%',height:58,display:'block'}}><line x1="0" y1="54" x2="600" y2="54" stroke="currentColor" opacity=".2"/>{item.timed.map((event,index)=>{const startAt=Math.min(...item.timed.map(value=>Date.parse(value.timestamp!)));const endAt=Math.max(...item.timed.map(value=>Date.parse(value.timestamp!)));const span=Math.max(1,endAt-startAt);const x=8+(Date.parse(event.timestamp!)-startAt)/span*584;const height=Math.max(4,Math.min(44,(event.pause_ms||0)/Math.max(1,...item.timed.map(value=>value.pause_ms||0))*44));return <rect key={`${event.line}-${index}`} x={x-2} y={54-height} width="4" height={height} rx="1" fill={event.kind==='full'?'#cf1322':event.kind==='young'?'#1677ff':'#8c8c8c'}><title>{`${event.timestamp} · ${event.kind} · ${event.pause_ms} ms`}</title></rect>;})}</svg></div>}
  </Card></Col>)}</Row>
  <Table size="small" style={{marginTop:14}} rowKey="key" dataSource={rows} pagination={{pageSize:8}} scroll={{x:true}} columns={[
   {title:'Time',dataIndex:'event',render:(event:GCEvent)=>new Date(event.timestamp!).toLocaleString(),width:180}, {title:'Node',dataIndex:'node'}, {title:'GC',dataIndex:'event',render:(event:GCEvent)=><Tag color={event.kind==='full'?'red':event.kind==='young'?'blue':'default'}>{event.kind}</Tag>}, {title:'Pause',dataIndex:'event',render:(event:GCEvent)=>`${event.pause_ms?.toFixed(1)} ms`,align:'right' as const}, {title:'Heap occupancy',dataIndex:'sample',render:(sample:PerformanceSample)=>sample.heap_used_percent >= 0 ? `${sample.heap_used_percent.toFixed(1)}%` : '—',align:'right' as const}, {title:'Search avg service time near event',dataIndex:'searchLatency',render:(value:number|undefined)=>value === undefined ? '—' : `${value.toFixed(2)} ms/op`},
  ]}/>
  {!allMatched && <Text type="secondary">No events aligned yet. Check that imported filenames include the exact node name/ID and GC log timestamps use the same clock/time zone as cluster telemetry.</Text>}
 </Card>;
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
        <GCCorrelation trends={response.trends} clusterId={clusterId}/>
        <Card title="Performance findings" extra={<Text type="secondary">Updated {new Date(response.generated_at).toLocaleTimeString()}</Text>} style={{ marginBottom: 16 }}><FindingList findings={findings} /></Card>
        <div className="performance-section-heading"><Title level={4}>Node performance</Title><Text type="secondary">{response.trends.length} node(s) · {response.range} window · in-memory hot window {response.hot_window_minutes} min</Text></div>
        {response.trends.length ? <Row gutter={[16, 16]}>{response.trends.map((trend: PerformanceTrend) => <Col xs={24} key={trend.node_id}><NodeCard trend={trend} /></Col>)}</Row> : <Card><Empty description="No performance samples yet. The background collector will populate this view shortly."><Button type="primary" icon={<ThunderboltOutlined />} onClick={collect} loading={collecting}>Collect first sample</Button></Empty></Card>}
      </>}
      {!query.isLoading && !response && !query.error && <Card><Empty description="Performance telemetry is not available yet."><Button type="primary" onClick={collect} loading={collecting}>Collect now</Button></Empty></Card>}
    </Spin>
  </div>;
}
