import React, { useMemo, useState } from 'react';
import { Button, Card, Col, Empty, Input, Modal, Row, Select, Space, Switch, Tag, Tooltip, Typography } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import type { IndexInfo } from '@/services/api';
import { formatBytes, formatNumber } from '@/shared/lib/format';
import { IndexDetailPanel } from './IndexDetailPanel';
import { layoutIndexTreemap, type StorageMetric } from '../lib/treemap';
import './index-storage-map.less';

const { Text } = Typography;
const healthColor = (health: string) => health?.toLowerCase() === 'green' ? '#16a34a' : health?.toLowerCase() === 'yellow' ? '#d97706' : '#dc2626';
const isClosed = (index: IndexInfo) => ['close', 'closed'].includes((index.status || '').toLowerCase());

export function IndexStorageMap({ clusterId, indices }: { clusterId: number; indices: IndexInfo[] }) {
  const [metric, setMetric] = useState<StorageMetric>('store_bytes');
  const [query, setQuery] = useState('');
  const [health, setHealth] = useState('all');
  const [showClosed, setShowClosed] = useState(false);
  const [selected, setSelected] = useState<string>();
  const filtered = useMemo(() => indices.filter(index =>
    (showClosed || !isClosed(index)) &&
    index.name.toLowerCase().includes(query.trim().toLowerCase()) &&
    (health === 'all' || (index.health || 'red').toLowerCase() === health)
  ), [indices, query, health, showClosed]);
  const rectangles = useMemo(() => layoutIndexTreemap(filtered, metric), [filtered, metric]);
  const total = rectangles.reduce((sum, rect) => sum + rect.bytes, 0);
  const selectedIndex = indices.find(index => index.name === selected);

  return <>
    <Card className="storage-map-card" title={<Space><span>Index Storage Map</span><Tag>{filtered.length} indices</Tag></Space>} extra={<Space wrap>
      <Select size="small" value={metric} onChange={setMetric} options={[{ label: 'Store Size', value: 'store_bytes' }, { label: 'Primary Store', value: 'primary_store_bytes' }]} />
      <Input size="small" allowClear prefix={<SearchOutlined />} placeholder="Search indices" value={query} onChange={event => setQuery(event.target.value)} style={{ width: 180 }} />
      <Select size="small" value={health} onChange={setHealth} options={[{ label: 'All health', value: 'all' }, { label: 'Green', value: 'green' }, { label: 'Yellow', value: 'yellow' }, { label: 'Red', value: 'red' }]} />
      <Space size={5}><Text type="secondary">Closed</Text><Switch size="small" checked={showClosed} onChange={setShowClosed}/></Space>
    </Space>}>
      <div className="storage-map-legend"><span><i style={{ background: '#16a34a' }}/>Green</span><span><i style={{ background: '#d97706' }}/>Yellow</span><span><i style={{ background: '#dc2626' }}/>Red / unknown</span><Text type="secondary">Visible total: {formatBytes(total)}</Text></div>
      {rectangles.length ? <div className="storage-map-canvas" role="group" aria-label="Index storage treemap">
        <svg viewBox="0 0 1000 560" preserveAspectRatio="none" role="img" aria-label="Index storage proportional map">
          {rectangles.map(rect => <Tooltip key={rect.index.name} placement="top" title={<div className="storage-map-tooltip"><b>{rect.index.name}</b><span>Store: {formatBytes(rect.index.store_bytes)}</span><span>Primary: {formatBytes(rect.index.primary_store_bytes)}</span><span>Share: {(rect.share * 100).toFixed(2)}%</span><span>Documents: {formatNumber(rect.index.docs || 0)}</span><span>Shards: {(rect.index.primaries || 0) + (rect.index.replicas || 0)} ({rect.index.primaries || 0} primary / {rect.index.replicas || 0} replica)</span><span>Health: {rect.index.health || 'unknown'}</span></div>}>
            <g className="storage-map-tile" onClick={() => setSelected(rect.index.name)} tabIndex={0} role="button" aria-label={`Open Index Profiler for ${rect.index.name}`} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') setSelected(rect.index.name); }}>
              <rect x={rect.x} y={rect.y} width={rect.width} height={rect.height} fill={healthColor(rect.index.health)} stroke="#fff" strokeWidth="3" vectorEffect="non-scaling-stroke"/>
              {rect.width > 70 && rect.height > 34 && <><text x={rect.x + 10} y={rect.y + 22} className="storage-map-name">{rect.index.name.length > Math.max(10, rect.width / 9) ? `${rect.index.name.slice(0, Math.max(8, Math.floor(rect.width / 9) - 1))}…` : rect.index.name}</text>{rect.height > 58 && <text x={rect.x + 10} y={rect.y + 43} className="storage-map-size">{formatBytes(rect.bytes)} · {(rect.share * 100).toFixed(2)}%</text>}</>}
            </g>
          </Tooltip>)}
        </svg>
      </div> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={filtered.length ? 'No indices with measurable storage' : 'No indices match the current filters'} />}
      <Row className="storage-map-footer" gutter={12}><Col><Text type="secondary">Area is proportional to {metric === 'store_bytes' ? 'total store bytes' : 'primary store bytes'} across the currently visible indices.</Text></Col><Col><Text type="secondary">Select a tile to open its Index Profiler.</Text></Col></Row>
    </Card>
    <Modal title={selectedIndex ? `Index Profiler · ${selectedIndex.name}` : 'Index Profiler'} open={!!selected} onCancel={() => setSelected(undefined)} footer={<Button onClick={() => setSelected(undefined)}>Close</Button>} width="min(1100px, 94vw)" destroyOnClose>
      {selectedIndex && <IndexDetailPanel clusterId={clusterId} name={selectedIndex.name}/>}
    </Modal>
  </>;
}
