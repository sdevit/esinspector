import React, { useDeferredValue, useEffect, useState } from 'react';
import '@/shared/i18n/features';
import i18n from '@/shared/i18n';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { VirtualShardTable } from './VirtualShardTable';
import { api, type ExplorerShardParams } from '@/services/api';
import type { ExplorerPanelProps } from '../types';
import { formatNumber } from '@/shared/lib/format';
const t = i18n.getFixedT(null, 'features');

const Tag = ({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: string }) => <span className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${tone === 'red' ? 'bg-red-500/10 text-red-600' : tone === 'green' ? 'bg-emerald-500/10 text-emerald-600' : tone === 'blue' ? 'bg-blue-500/10 text-blue-600' : 'bg-muted text-muted-foreground'}`}>{children}</span>;
const Stat = ({ label, value }: { label: string; value: React.ReactNode }) => <div className="rounded-lg border bg-card p-3"><div className="text-xs text-muted-foreground">{label}</div><div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div></div>;
function DataTable({ columns, rows, empty }: { columns: string[]; rows: React.ReactNode[][]; empty?: string }) { return rows.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b text-xs text-muted-foreground">{columns.map(column => <th key={column} className="px-3 py-2">{column}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={index} className="border-b last:border-0">{row.map((cell, cellIndex) => <td key={cellIndex} className="px-3 py-2">{cell}</td>)}</tr>)}</tbody></table></div> : <p className="p-5 text-center text-sm text-muted-foreground">{empty || 'No data available'}</p>; }

export function ExplorerPanel({ clusterId, mode }: ExplorerPanelProps) {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState('all'); const [query, setQuery] = useState(''); const deferredQuery = useDeferredValue(query);
  const [page, setPage] = useState(1); const [pageSize, setPageSize] = useState(200); const [sort, setSort] = useState('index'); const [order, setOrder] = useState<'asc' | 'desc'>('asc');
  const summaryKey = ['cluster', clusterId, 'explorer', 'summary'];
  const summaryQuery = useQuery({ queryKey: summaryKey, queryFn: () => api.explorerSummary(clusterId), enabled: !!clusterId });
  const shardParams: ExplorerShardParams = { page, page_size: pageSize, state: filter, q: deferredQuery, sort, order };
  const shardQuery = useQuery({ queryKey: ['cluster', clusterId, 'explorer', 'shards', shardParams], queryFn: () => api.explorerShards(clusterId, shardParams), enabled: !!clusterId && mode === 'shards', placeholderData: previous => previous });
  const data = summaryQuery.data; const busy = summaryQuery.isFetching || (mode === 'shards' && shardQuery.isFetching);
  useEffect(() => { if (summaryQuery.error) toast.error(`Explorer query failed: ${summaryQuery.error.message}`); }, [summaryQuery.error]);
  useEffect(() => { if (shardQuery.error) toast.error(`Shard query failed: ${shardQuery.error.message}`); }, [shardQuery.error]);
  const nodes = data?.nodes || []; const recoveries = data?.recoveries || []; const distribution = data?.shard_distribution || [];
  const shardCount = data?.shard_count ?? 0; const unassigned = data?.unassigned_shards ?? 0; const relocating = data?.relocating_shards ?? 0; const initializing = data?.initializing_shards ?? 0;
  const shardRows = shardQuery.data?.items ?? []; const total = shardQuery.data?.total ?? 0; const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const refresh = async () => {
    setPage(1);
    try {
      const fresh = await api.explorerSummary(clusterId, true);
      queryClient.setQueryData(summaryKey, fresh);
      await queryClient.invalidateQueries({ queryKey: ['cluster', clusterId, 'explorer', 'shards'] });
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Could not refresh cluster topology")); }
  };
  const Progress = ({ value }: { value: number }) => <div className="min-w-20"><div className="h-2 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${(value || 0) >= 90 ? 'bg-red-500' : 'bg-primary'}`} style={{ width: `${Math.max(0, Math.min(100, value || 0))}%` }}/></div><span className="text-xs text-muted-foreground">{Math.round(value || 0)}%</span></div>;
  const changeFilter = (value: string) => { setFilter(value); setPage(1); };
  const changeQuery = (value: string) => { setQuery(value); setPage(1); };
  const changeSort = (value: string) => { setSort(value); setPage(1); };
  return <div className="explorer-page space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap gap-2"><Tag tone="blue">{nodes.length} {t("nodes")}</Tag><Tag>{formatNumber(shardCount)} {t("shard copies")}</Tag><Tag tone={unassigned ? 'red' : 'green'}>{formatNumber(unassigned)} {t("unassigned")}</Tag></div><Button variant="outline" size="sm" onClick={refresh} disabled={busy}><RefreshCw size={14}/>{t("Refresh topology")}</Button></div>
    {summaryQuery.isLoading ? <p className="p-8 text-center text-sm text-muted-foreground">{t("Loading cluster topology…")}</p> : summaryQuery.error ? <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/5 p-4 text-sm">{t("Could not load cluster topology.")} <Button size="sm" variant="outline" onClick={refresh}>{t("Retry")}</Button></div> : mode === 'cluster' ? <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Stat label={t("Nodes")} value={nodes.length}/><Stat label={t("Shard copies")} value={formatNumber(shardCount)}/><Stat label={t("Unassigned")} value={formatNumber(unassigned)}/><Stat label={t("Recovering")} value={formatNumber(initializing + relocating)}/></div>
      <section className="rounded-xl border bg-card p-4"><h3 className="mb-3 font-semibold">{t("Node topology")} <span className="ml-2 text-xs font-normal text-muted-foreground">{t("Roles and resource pressure")}</span></h3><DataTable columns={[t("Node"), t("Roles"), t("Heap"), t("CPU"), t("Disk"), t("Shard copies")]} rows={nodes.map((node: any) => [<div><strong>{node.name}</strong><div className="text-xs text-muted-foreground">{node.id}</div></div>, node.roles?.length ? node.roles.join(', ') : t("legacy / unknown"), <Progress value={node.heap_percent}/>, `${node.cpu_percent || 0}%`, <Progress value={node.disk_percent}/>, distribution.find(item => item.node === node.name)?.count ?? 0])}/></section>
      <div className="grid gap-4 xl:grid-cols-2"><section className="rounded-xl border bg-card p-4"><h3 className="mb-3 font-semibold">{t("Shard placement by node")}</h3><DataTable columns={[t("Node"), 'Shard copies']} rows={distribution.map(item => [item.node, <strong>{formatNumber(item.count)}</strong>])}/></section><section className="rounded-xl border bg-card p-4"><h3 className="mb-3 font-semibold">{t("Cluster settings")}</h3><pre className="index-json max-h-96 overflow-auto rounded bg-muted/50 p-3 text-xs">{JSON.stringify(data?.cluster_settings || {}, null, 2)}</pre></section></div>
    </> : <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Stat label={t("Total copies")} value={formatNumber(shardCount)}/><Stat label={t("Unassigned")} value={formatNumber(unassigned)}/><Stat label={t("Relocating")} value={formatNumber(relocating)}/><Stat label={t("Initializing")} value={formatNumber(initializing)}/></div>
      {!!unassigned && <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/5 p-3 text-sm"><strong>{formatNumber(unassigned)} {t("shard copies are unassigned")}</strong><p className="mt-1 text-muted-foreground">{t("Inspect the recorded unassigned reason. Allocation explanations can be requested for individual shards through DevTools using POST /_cluster/allocation/explain.")}</p></div>}
      <section className="rounded-xl border bg-card p-4"><header className="mb-3 flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">{t("Shard analyzer")}</h3><div className="flex flex-wrap gap-2"><label className="sr-only" htmlFor="shard-filter">{t("Filter shards")}</label><input id="shard-filter" className="h-9 w-56 rounded-md border bg-background px-3 text-sm" placeholder={t("Filter index, node or reason")} value={query} onChange={event => changeQuery(event.target.value)}/><label className="sr-only" htmlFor="shard-state">{t("Shard state")}</label><select id="shard-state" className="h-9 rounded-md border bg-background px-2 text-sm" value={filter} onChange={event => changeFilter(event.target.value)}><option value="all">{t("All states")}</option>{['UNASSIGNED', 'STARTED', 'RELOCATING', 'INITIALIZING'].map(state => <option key={state}>{state}</option>)}</select><label className="sr-only" htmlFor="shard-sort">{t("Sort shards")}</label><select id="shard-sort" className="h-9 rounded-md border bg-background px-2 text-sm" value={sort} onChange={event => changeSort(event.target.value)}>{[['index',t("Index")],['shard',t("Shard")],['state',t("State")],['node',t("Node")],['docs',t("Docs")],['store',t("Store")]].map(([value,label])=><option key={value} value={value}>{t("Sort:")} {label}</option>)}</select><button type="button" className="h-9 rounded-md border px-3 text-sm" onClick={()=>{setOrder(value=>value==='asc'?'desc':'asc');setPage(1);}} aria-label={t(order==='asc'?'Sort descending':'Sort ascending')}>{order==='asc'?'↑':'↓'}</button></div></header>
        {shardQuery.isLoading ? <p className="p-6 text-center text-sm text-muted-foreground">{t("Loading shard page…")}</p> : <VirtualShardTable data={shardRows} total={total} height={620}/> }
        <footer className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>{formatNumber(total)} {t("shard copies")} · {t("page")} {page} {t("of")} {pageCount}{shardQuery.isFetching?` · ${t("updating")}`:''}</span><div className="flex items-center gap-2"><label htmlFor="shard-page-size">{t("Rows")}</label><select id="shard-page-size" className="h-8 rounded border bg-background px-2" value={pageSize} onChange={event=>{setPageSize(Number(event.target.value));setPage(1);}}><option value={20}>20</option><option value={50}>50</option><option value={100}>100</option><option value={200}>200</option></select><Button size="sm" variant="outline" disabled={page===1||shardQuery.isFetching} onClick={()=>setPage(value=>Math.max(1,value-1))}>{t("Previous")}</Button><Button size="sm" variant="outline" disabled={page>=pageCount||shardQuery.isFetching} onClick={()=>setPage(value=>Math.min(pageCount,value+1))}>{t("Next")}</Button></div></footer>
      </section>
      <section className="rounded-xl border bg-card p-4"><h3 className="mb-3 font-semibold">{t("Active recoveries ·")} {recoveries.length}</h3><DataTable columns={[t("Index"), t("Shard"), t("Stage"), t("Type"), t("Source"), t("Target"), t("Files"), t("Bytes"), t("Translog")]} rows={recoveries.map((recovery: any) => [recovery.index, recovery.shard, <Tag tone="blue">{recovery.stage}</Tag>, recovery.type, recovery.source_node, recovery.target_node, recovery.files_percent, recovery.bytes_percent, recovery.translog_percent])} empty={t("No active shard recoveries")}/></section>
    </>}
  </div>;
}
