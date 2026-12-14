import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Cpu, HardDrive, MemoryStick, RefreshCw, Search, Server } from 'lucide-react';
import { api, type ClusterNode } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatNumber } from '@/shared/lib/format';
import { toast } from '@/components/ui/toast';
import '@/shared/i18n/features';

function Pressure({ label, value, icon: Icon }: { label:string; value:number; icon:typeof Cpu }) {
  const safe = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
  const tone = safe >= 90 ? 'critical' : safe >= 75 ? 'warning' : 'normal';
  return <div className="node-pressure"><div className="node-pressure-heading"><span><Icon size={14}/>{label}</span><strong>{safe.toFixed(1)}%</strong></div><div className="node-pressure-track"><span className={`is-${tone}`} style={{width:`${safe}%`}}/></div></div>;
}

export function NodesPanel({ clusterId }: { clusterId:number }) {
  const { t } = useTranslation('features');
  const [query, setQuery] = useState('');
  const nodesQuery = useQuery({ queryKey:['cluster',clusterId,'nodes'], queryFn:({signal})=>api.nodes(clusterId,signal), enabled:!!clusterId });
  const nodes = nodesQuery.data ?? [];
  const filtered = useMemo(() => { const needle=query.trim().toLocaleLowerCase(); return needle ? nodes.filter(node => [node.name,node.id,...node.roles].join(' ').toLocaleLowerCase().includes(needle)) : nodes; },[nodes,query]);
  const refresh = async () => { try { await nodesQuery.refetch(); } catch (error) { toast.error(error instanceof Error ? error.message : t('Could not refresh node inventory')); } };
  const rejected = nodes.reduce((sum,node)=>sum+(node.thread_pool_rejected||0),0);
  return <section className="nodes-page">
    <div className="nodes-toolbar"><div className="nodes-summary"><span className="nodes-summary-icon"><Server size={17}/></span><div><strong>{formatNumber(nodes.length)} {t('nodes')}</strong><small>{t('Live cluster node inventory')}</small></div></div><div className="nodes-actions"><div className="nodes-search"><Search size={15}/><Input aria-label={t('Filter nodes')} placeholder={t('Filter nodes…')} value={query} onChange={event=>setQuery(event.target.value)}/></div><Button variant="ghost" size="icon" aria-label={t('Refresh nodes')} title={t('Refresh nodes')} onClick={refresh} disabled={nodesQuery.isFetching}><RefreshCw size={16}/></Button></div></div>
    {nodesQuery.isLoading ? <div className="nodes-empty">{t('Loading node inventory…')}</div> : nodesQuery.isError ? <div role="alert" className="nodes-empty">{t('Could not load node inventory.')} <Button size="sm" variant="outline" onClick={refresh}>{t('Retry')}</Button></div> : <>
      <div className="nodes-overview-grid"><article><span>{t('Total nodes')}</span><strong>{formatNumber(nodes.length)}</strong></article><article><span>{t('Data nodes')}</span><strong>{formatNumber(nodes.filter(node=>node.roles?.includes('data')).length)}</strong></article><article><span>{t('Thread pool queue')}</span><strong>{formatNumber(nodes.reduce((sum,node)=>sum+(node.thread_pool_queue||0),0))}</strong></article><article><span>{t('Rejected tasks')}</span><strong className={rejected?'text-amber-600':''}>{formatNumber(rejected)}</strong></article></div>
      {filtered.length ? <div className="nodes-grid">{filtered.map((node:ClusterNode)=><article className="node-card" key={node.id}><header><span className="node-card-icon"><Server size={17}/></span><div className="node-card-title"><strong title={node.name}>{node.name}</strong><small>{node.id}</small></div><span className="node-state-dot" title={t('Connected')}/></header><div className="node-role-list">{(node.roles?.length?node.roles:[t('legacy / unknown')]).map(role=><span key={role}>{role}</span>)}</div><div className="node-pressures"><Pressure label={t('JVM heap')} value={node.heap_percent} icon={MemoryStick}/><Pressure label={t('CPU')} value={node.cpu_percent} icon={Cpu}/><Pressure label={t('Disk')} value={node.disk_percent} icon={HardDrive}/></div><footer><span>{t('Thread pool active')} <b>{formatNumber(node.thread_pool_active||0)}</b></span><span>{t('Queue')} <b>{formatNumber(node.thread_pool_queue||0)}</b></span><span className={node.thread_pool_rejected?'is-rejected':''}>{t('Rejected')} <b>{formatNumber(node.thread_pool_rejected||0)}</b></span></footer></article>)}</div> : <div className="nodes-empty">{nodes.length?t('No nodes match the current filter'):t('No nodes reported by this cluster')}</div>}
    </>}
  </section>;
}
