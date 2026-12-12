import React, { useMemo, useState } from 'react';
import '@/shared/i18n/features';
import i18n from '@/shared/i18n';
import { Dialog } from '@base-ui/react/dialog';
import type { IndexInfo } from '@/services/api';
import { formatBytes, formatNumber } from '@/shared/lib/format';
import { IndexDetailPanel } from './IndexDetailPanel';
import { layoutIndexTreemap, type StorageMetric } from '../lib/treemap';
import './index-storage-map.less';
const t = i18n.getFixedT(null, 'features');

const healthColor = (health: string) => health?.toLowerCase() === 'green' ? '#16a34a' : health?.toLowerCase() === 'yellow' ? '#d97706' : '#dc2626';
const isClosed = (index: IndexInfo) => ['close', 'closed'].includes((index.status || '').toLowerCase());

export function IndexStorageMap({ clusterId, indices }: { clusterId: number; indices: IndexInfo[] }) {
  const [metric, setMetric] = useState<StorageMetric>('store_bytes');
  const [query, setQuery] = useState('');
  const [health, setHealth] = useState('all');
  const [showClosed, setShowClosed] = useState(false);
  const [selected, setSelected] = useState<string>();
  const filtered = useMemo(() => indices.filter(index =>
    (showClosed || !isClosed(index)) && index.name.toLowerCase().includes(query.trim().toLowerCase()) &&
    (health === 'all' || (index.health || 'red').toLowerCase() === health)
  ), [indices, query, health, showClosed]);
  const rectangles = useMemo(() => layoutIndexTreemap(filtered, metric), [filtered, metric]);
  const total = rectangles.reduce((sum, rect) => sum + rect.bytes, 0);
  const selectedIndex = indices.find(index => index.name === selected);

  return <>
    <section className="storage-map-card rounded-xl border bg-card p-4 shadow-sm">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 font-semibold">{t("Index Storage Map")} <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">{filtered.length} {t("indices")}</span></div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="storage-metric">{t("Storage metric")}</label>
          <select id="storage-metric" className="h-8 rounded-md border bg-background px-2 text-sm" value={metric} onChange={event => setMetric(event.target.value as StorageMetric)}><option value="store_bytes">{t("Store Size")}</option><option value="primary_store_bytes">{t("Primary Store")}</option></select>
          <label className="sr-only" htmlFor="storage-search">{t("Search indices")}</label>
          <input id="storage-search" className="h-8 w-44 rounded-md border bg-background px-3 text-sm" placeholder={t("Search indices")} value={query} onChange={event => setQuery(event.target.value)} />
          <label className="sr-only" htmlFor="storage-health">{t("Health filter")}</label>
          <select id="storage-health" className="h-8 rounded-md border bg-background px-2 text-sm" value={health} onChange={event => setHealth(event.target.value)}><option value="all">{t("All health")}</option><option value="green">{t("Green")}</option><option value="yellow">{t("Yellow")}</option><option value="red">{t("Red")}</option></select>
          <label className="flex items-center gap-2 text-sm text-muted-foreground"><input type="checkbox" checked={showClosed} onChange={event => setShowClosed(event.target.checked)} /> {t("Show closed")}</label>
        </div>
      </header>
      <div className="storage-map-legend mb-3 flex flex-wrap items-center gap-4 text-xs"><span><i style={{ background: '#16a34a' }}/>{t("Green")}</span><span><i style={{ background: '#d97706' }}/>{t("Yellow")}</span><span><i style={{ background: '#dc2626' }}/>{t("Red / unknown")}</span><span className="ml-auto text-muted-foreground">{t("Visible total:")} {formatBytes(total)}</span></div>
      {rectangles.length ? <div className="storage-map-canvas" role="group" aria-label={t("Index storage treemap")}>
        <svg viewBox="0 0 1000 560" preserveAspectRatio="none" role="img" aria-label={t("Index storage proportional map")}>
          {rectangles.map(rect => <g key={rect.index.name} className={`storage-map-tile ${selected === rect.index.name ? 'is-selected' : ''}`} onClick={() => setSelected(rect.index.name)} tabIndex={0} role="button" aria-pressed={selected === rect.index.name} aria-label={`Open Index Profiler for ${rect.index.name}`} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(rect.index.name); } }}>
            <title>{`${rect.index.name}\nStore: ${formatBytes(rect.index.store_bytes)}\nPrimary: ${formatBytes(rect.index.primary_store_bytes)}\nShare: ${(rect.share * 100).toFixed(2)}%\nDocuments: ${formatNumber(rect.index.docs || 0)}\nShards: ${(rect.index.primaries || 0) + (rect.index.replicas || 0)}\nHealth: ${rect.index.health || 'unknown'}`}</title>
            <rect x={rect.x} y={rect.y} width={rect.width} height={rect.height} fill={healthColor(rect.index.health)} stroke="#fff" strokeWidth="3" vectorEffect="non-scaling-stroke"/>
            {rect.width > 70 && rect.height > 34 && <><text x={rect.x + 10} y={rect.y + 22} className="storage-map-name">{rect.index.name.length > Math.max(10, rect.width / 9) ? `${rect.index.name.slice(0, Math.max(8, Math.floor(rect.width / 9) - 1))}…` : rect.index.name}</text>{rect.height > 58 && <text x={rect.x + 10} y={rect.y + 43} className="storage-map-size">{formatBytes(rect.bytes)} · {(rect.share * 100).toFixed(2)}%</text>}</>}
          </g>)}
        </svg>
      </div> : <div className="flex min-h-40 items-center justify-center text-sm text-muted-foreground">{filtered.length ? t("No indices with measurable storage") : t("No indices match the current filters")}</div>}
      <footer className="storage-map-footer mt-3 flex flex-wrap gap-3 text-xs text-muted-foreground"><span>{t("Area is proportional to")} {metric === 'store_bytes' ? t("total store bytes") : t("primary store bytes")} {t("across the currently visible indices.")}</span><span>{t("Select a tile to open its Index Profiler.")}</span></footer>
    </section>
    <Dialog.Root open={!!selected} onOpenChange={open => { if (!open) setSelected(undefined); }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Viewport className="fixed inset-0 z-50 flex items-center justify-center p-3">
          <Dialog.Popup className="max-h-[94vh] w-[min(1100px,94vw)] overflow-y-auto rounded-xl border bg-background p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between gap-3"><Dialog.Title className="font-semibold">{selectedIndex ? `Index Profiler · ${selectedIndex.name}` : t("Index Profiler")}</Dialog.Title><Dialog.Close className="rounded-md px-2 py-1 text-muted-foreground hover:bg-muted" aria-label={t("Close")}>×</Dialog.Close></div>
            {selectedIndex && <IndexDetailPanel clusterId={clusterId} name={selectedIndex.name}/>}
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  </>;
}
