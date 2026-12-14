import { useTranslation } from 'react-i18next';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minimize2, X } from 'lucide-react';
import '@/shared/i18n/features';
import { Dialog } from '@/components/ui/dialog';
import type { IndexInfo } from '@/services/api';
import { formatBytes, formatNumber } from '@/shared/lib/format';
import { IndexDetailPanel } from './IndexDetailPanel';
import { layoutIndexTreemap, type StorageMetric } from '../lib/treemap';
import './index-storage-map.less';
import { SelectField } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useSettingsStore } from '@/shared/store/settings';

const TILE_PALETTE = ['#2563eb', '#0891b2', '#0f9f78', '#65a30d', '#ca8a04', '#ea580c', '#db2777', '#7c3aed', '#475569', '#0d9488'];
const tileColor = (name: string) => {
  let hash = 2166136261;
  for (let i = 0; i < name.length; i++) hash = Math.imul(hash ^ name.charCodeAt(i), 16777619);
  return TILE_PALETTE[(hash >>> 0) % TILE_PALETTE.length];
};
const isClosed = (index: IndexInfo) => ['close', 'closed'].includes((index.status || '').toLowerCase());

export function IndexStorageMap({ clusterId, indices }: { clusterId: number; indices: IndexInfo[] }) {
  const { t } = useTranslation('features');
  const themePreference = useSettingsStore(state => state.theme);
  const systemDark = typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const popupThemeClass = themePreference === 'dark' || (themePreference === 'system' && systemDark) ? 'dark theme-dark' : '';
  const [metric, setMetric] = useState<StorageMetric>('store_bytes');
  const [query, setQuery] = useState('');
  const [health, setHealth] = useState('all');
  const [showClosed, setShowClosed] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [maximized, setMaximized] = useState(false);
  const [focusedTile, setFocusedTile] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const filtered = useMemo(() => indices.filter(index =>
    (showClosed || !isClosed(index)) && index.name.toLowerCase().includes(query.trim().toLowerCase()) &&
    (health === 'all' || (index.health || 'red').toLowerCase() === health)
  ), [indices, query, health, showClosed]);
  const rectangles = useMemo(() => layoutIndexTreemap(filtered, metric), [filtered, metric]);
  const total = useMemo(() => rectangles.reduce((sum, rect) => sum + rect.bytes, 0), [rectangles]);
  const selectedIndex = indices.find(index => index.name === selected);
  useEffect(() => { setFocusedTile(value => Math.min(value, Math.max(0, rectangles.length - 1))); }, [rectangles.length]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const ratio = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    canvas.width = Math.round(1000 * ratio);
    canvas.height = Math.round(560 * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, 1000, 560);
    context.fillStyle = 'rgba(100,116,139,.08)';
    context.fillRect(0, 0, 1000, 560);
    rectangles.forEach((rect, index) => {
      context.fillStyle = tileColor(rect.index.name);
      context.fillRect(rect.x, rect.y, rect.width, rect.height);
      context.strokeStyle = 'rgba(255,255,255,.84)';
      context.lineWidth = 2;
      context.strokeRect(rect.x + 1, rect.y + 1, Math.max(0, rect.width - 2), Math.max(0, rect.height - 2));
      if (rect.width > 70 && rect.height > 34) {
        context.save();
        context.beginPath();
        context.rect(rect.x + 7, rect.y + 5, Math.max(0, rect.width - 14), Math.max(0, rect.height - 10));
        context.clip();
        context.fillStyle = '#fff';
        context.shadowColor = 'rgba(15,23,42,.42)';
        context.shadowBlur = 2;
        context.font = '600 16px Inter, ui-sans-serif, system-ui, sans-serif';
        const maxNameWidth = Math.max(0, rect.width - 20);
        let label = rect.index.name;
        while (label.length > 5 && context.measureText(label).width > maxNameWidth) label = `${label.slice(0, -2)}…`;
        context.fillText(label, rect.x + 10, rect.y + 22, maxNameWidth);
        if (rect.height > 58) {
          context.font = '500 13px Inter, ui-sans-serif, system-ui, sans-serif';
          context.fillText(`${formatBytes(rect.bytes)} · ${(rect.share * 100).toFixed(2)}%`, rect.x + 10, rect.y + 43, maxNameWidth);
        }
        context.restore();
      }
      if (index === focusedTile) {
        context.strokeStyle = '#fff';
        context.lineWidth = 3;
        context.strokeRect(rect.x + 2, rect.y + 2, Math.max(0, rect.width - 4), Math.max(0, rect.height - 4));
      }
    });
  }, [rectangles, focusedTile]);

  const hitTest = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / Math.max(1, bounds.width) * 1000;
    const y = (event.clientY - bounds.top) / Math.max(1, bounds.height) * 560;
    return rectangles.findIndex(rect => x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height);
  };

  return <>
    <section className="storage-map-card rounded-xl border bg-card p-4 shadow-sm">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 font-semibold">{t("Index Storage Map")} <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">{filtered.length} {t("indices")}</span></div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="storage-metric">{t("Storage metric")}</label>
          <SelectField id="storage-metric" className="h-8 min-w-36" value={metric} onValueChange={value => setMetric(value as StorageMetric)} options={[{value:"store_bytes",label:t("Store Size")},{value:"primary_store_bytes",label:t("Primary Store")}]} />
          <label className="sr-only" htmlFor="storage-search">{t("Search indices")}</label>
          <input id="storage-search" className="h-8 w-44 rounded-md border bg-background px-3 text-sm" placeholder={t("Search indices")} value={query} onChange={event => setQuery(event.target.value)} />
          <label className="sr-only" htmlFor="storage-health">{t("Health filter")}</label>
          <SelectField id="storage-health" className="h-8 min-w-32" value={health} onValueChange={setHealth} options={[{value:"all",label:t("All health")},{value:"green",label:t("Green")},{value:"yellow",label:t("Yellow")},{value:"red",label:t("Red")}]} />
          <Switch checked={showClosed} onCheckedChange={setShowClosed} label={t("Show closed")}/>
        </div>
      </header>
      <div className="storage-map-legend mb-3 flex flex-wrap items-center gap-4 text-xs"><span><i className="storage-map-palette"/>{t("Each color represents an index")}</span><span className="ml-auto text-muted-foreground">{t("Visible total:")} {formatBytes(total)}</span></div>
      {rectangles.length ? <div className="storage-map-canvas" role="group" aria-label={t("Index storage treemap")}>
        <canvas ref={canvasRef} className="storage-map-canvas-surface" role="application" tabIndex={0}
          data-tile-count={rectangles.length} data-palette-size={TILE_PALETTE.length}
          aria-label={`${t("Index storage proportional map")}${rectangles[focusedTile] ? ` · ${rectangles[focusedTile].index.name}` : ''}. ${t("Use arrow keys to move between indices and Enter to inspect.")}`}
          onClick={event => { const hit = hitTest(event); if (hit >= 0) { setFocusedTile(hit); setSelected(rectangles[hit].index.name); } }}
          onKeyDown={event => { if (!rectangles.length) return; if (event.key === 'ArrowRight' || event.key === 'ArrowDown') { event.preventDefault(); setFocusedTile(value => (value + 1) % rectangles.length); } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') { event.preventDefault(); setFocusedTile(value => (value - 1 + rectangles.length) % rectangles.length); } else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(rectangles[focusedTile]?.index.name); } }} />
      </div> : <div className="flex min-h-40 items-center justify-center text-sm text-muted-foreground">{filtered.length ? t("No indices with measurable storage") : t("No indices match the current filters")}</div>}
      <footer className="storage-map-footer mt-3 flex flex-wrap gap-3 text-xs text-muted-foreground"><span>{t("Area is proportional to")} {metric === 'store_bytes' ? t("total store bytes") : t("primary store bytes")} {t("across the currently visible indices.")}</span><span>{t("Select a tile to open its Index Profiler.")}</span></footer>
    </section>
    <Dialog.Root open={!!selected} onOpenChange={(open, eventDetails) => { if (!open && eventDetails.reason !== 'outside-press') { setSelected(undefined); setMaximized(false); } }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="ui-dialog-backdrop fixed inset-0 z-50 bg-black/50" />
        <Dialog.Viewport className="storage-profiler-viewport fixed inset-0 z-50 flex items-center justify-center p-3">
          <Dialog.Popup className={`storage-profiler-popup ui-dialog-popup ${popupThemeClass} ${maximized ? 'is-maximized' : ''}`}>
            <div className="storage-profiler-heading"><Dialog.Title className="min-w-0 truncate font-semibold">{selectedIndex ? `Index Profiler · ${selectedIndex.name}` : t("Index Profiler")}</Dialog.Title><div className="flex shrink-0 items-center gap-1"><button type="button" className="storage-profiler-icon" onClick={() => setMaximized(value => !value)} aria-label={maximized ? t("Restore") : t("Maximize")}>{maximized ? <Minimize2 size={17}/> : <Maximize2 size={17}/>}</button><Dialog.Close className="storage-profiler-icon" aria-label={t("Close")}><X size={18}/></Dialog.Close></div></div>
            {selectedIndex && <IndexDetailPanel clusterId={clusterId} name={selectedIndex.name}/>}
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  </>;
}
