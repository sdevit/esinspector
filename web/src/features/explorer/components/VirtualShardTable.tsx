import React, { useMemo, useRef } from 'react';
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { formatBytes, formatNumber } from '@/shared/lib/format';
import type { ExplorerShard } from '@/services/api';

type Props = { data: ExplorerShard[]; total: number; height?: number };
const widths: Record<string, number> = { index: 240, shard: 72, primary: 90, state: 120, node: 160, ip: 130, docs: 110, store: 120, unassigned_reason: 220 };
const columns: ColumnDef<ExplorerShard>[] = [
  { accessorKey: 'index', header: 'Index', cell: ({ getValue }) => <strong className="truncate">{String(getValue())}</strong> },
  { accessorKey: 'shard', header: 'Shard' },
  { accessorKey: 'primary', header: 'Copy', cell: ({ getValue }) => <span className={`shard-pill ${getValue() === 'p' ? 'is-primary' : ''}`}>{getValue() === 'p' ? 'Primary' : 'Replica'}</span> },
  { accessorKey: 'state', header: 'State', cell: ({ getValue }) => { const state = String(getValue()); return <span className={`shard-pill ${state === 'STARTED' ? 'is-started' : state === 'UNASSIGNED' ? 'is-unassigned' : ''}`}>{state}</span>; } },
  { accessorKey: 'node', header: 'Node', cell: ({ getValue }) => String(getValue() || '—') },
  { accessorKey: 'ip', header: 'IP', cell: ({ getValue }) => String(getValue() || '—') },
  { accessorKey: 'docs', header: 'Docs', cell: ({ getValue }) => { const value = Number(getValue()); return Number.isFinite(value) ? formatNumber(value) : '—'; } },
  { accessorKey: 'store', header: 'Store', cell: ({ getValue }) => { const value = Number(getValue()); return Number.isFinite(value) ? formatBytes(value) : String(getValue() || '—'); } },
  { accessorKey: 'unassigned_reason', header: 'Unassigned reason', cell: ({ getValue }) => <span className="text-muted-foreground">{String(getValue() || '—')}</span> },
];

export function VirtualShardTable({ data, total, height = 620 }: Props) {
  const parentRef = useRef<HTMLDivElement>(null);
  const table = useReactTable({ data, columns, getCoreRowModel: getCoreRowModel(), getRowId: row => `${row.index}:${row.shard}:${row.primary}:${row.node}` });
  const rows = table.getRowModel().rows;
  const virtualizer = useVirtualizer({ count: rows.length, getScrollElement: () => parentRef.current, estimateSize: () => 42, overscan: 12 });
  const virtualRows = virtualizer.getVirtualItems();
  const totalWidth = useMemo(() => table.getAllLeafColumns().reduce((sum, column) => sum + (widths[column.id] ?? 120), 0), [table]);
  return <section className="virtual-shard-table" aria-label="Virtualized shard table">
    <div ref={parentRef} className="virtual-shard-scroll" style={{ height }} role="region" aria-label="Scrollable shard results" tabIndex={0}>
      <table className="virtual-shard-grid" style={{ width: totalWidth, minWidth: '100%' }}>
        <thead><tr>{table.getHeaderGroups().map(group => group.headers.map(header => <th key={header.id} style={{ width: widths[header.column.id] ?? 120 }}><span>{flexRender(header.column.columnDef.header, header.getContext())}</span></th>))}</tr></thead>
        <tbody style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
          {virtualRows.map(virtualRow => {
            const row = rows[virtualRow.index];
            return <tr key={row.id} data-index={virtualRow.index} className="virtual-shard-row" style={{ position: 'absolute', transform: `translateY(${virtualRow.start}px)`, display: 'flex', width: '100%', height: 42 }}>
              {row.getVisibleCells().map(cell => <td key={cell.id} style={{ width: widths[cell.column.id] ?? 120, flex: `0 0 ${widths[cell.column.id] ?? 120}px` }}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}
            </tr>;
          })}
          {!rows.length && <tr className="virtual-shard-empty"><td colSpan={columns.length}>No shards match the current filters</td></tr>}
        </tbody>
      </table>
    </div>
    <p className="virtual-shard-hint" aria-live="polite">Showing {virtualRows.length} rendered rows of {formatNumber(data.length)} on this server page · {formatNumber(total)} matching shard copies in total.</p>
  </section>;
}
