import React, { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useInspectionHistory } from '../hooks/useInspectionHistory';
import type { InspectionPanelProps } from '../types';

const severityClass: Record<string, string> = { critical: 'border-red-500/40 bg-red-500/5', warning: 'border-amber-500/40 bg-amber-500/5', info: 'border-blue-500/40 bg-blue-500/5' };
export function InspectionPanel({ clusterId, onRun }: InspectionPanelProps) {
  const queryClient = useQueryClient();
  const historyQuery = useInspectionHistory(clusterId);
  const rows = historyQuery.data ?? [];
  const [severity, setSeverity] = useState('all');
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['cluster', clusterId, 'inspection-history'] });
  useEffect(() => { if (historyQuery.error) toast.error(historyQuery.error.message); }, [historyQuery.error]);
  const run = async () => { setBusy(true); try { await onRun(); await refresh(); } catch (error) { toast.error(error instanceof Error ? error.message : 'Inspection failed'); } finally { setBusy(false); } };
  const parseFindings = (record: { findings?: string }) => { try { return JSON.parse(record.findings || '[]') as any[]; } catch { return []; } };
  return <section className="rounded-xl border bg-card p-4 shadow-sm">
    <header className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">Inspection runs</h2><div className="flex flex-wrap gap-2"><label className="sr-only" htmlFor="inspection-severity">Filter severity</label><select id="inspection-severity" className="h-9 rounded-md border bg-background px-3 text-sm" value={severity} onChange={event => setSeverity(event.target.value)}><option value="all">All severities</option><option value="critical">Critical</option><option value="warning">Warning</option><option value="info">Info</option></select><Button variant="outline" size="sm" onClick={refresh}><RefreshCw size={14}/>Refresh</Button><Button size="sm" onClick={run} disabled={busy}>{busy ? 'Running…' : 'Run full inspection'}</Button></div></header>
    <div className="mb-4 rounded-lg border border-blue-500/30 bg-blue-500/5 p-3 text-sm"><strong>Baseline inspection</strong><p className="mt-1 text-muted-foreground">Checks cluster health, JVM pressure, unassigned shards, shard density, replica safety, primary shard sizing and deleted-document ratios. Expand a run to review evidence and remediation guidance.</p></div>
    {historyQuery.isLoading ? <p className="p-6 text-center text-sm text-muted-foreground">Loading inspection history…</p> : rows.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b text-xs text-muted-foreground"><th className="px-3 py-2">Started</th><th className="px-3 py-2">Findings</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Details</th></tr></thead><tbody>{rows.map((record: any) => <React.Fragment key={record.id}><tr className="border-b"><td className="px-3 py-3">{new Date(record.created_at).toLocaleString()}</td><td className="px-3 py-3"><span className={`rounded-full px-2 py-1 text-xs ${record.finding_count ? 'bg-amber-500/10 text-amber-600' : 'bg-emerald-500/10 text-emerald-600'}`}>{record.finding_count}</span></td><td className="px-3 py-3">{record.status}</td><td className="px-3 py-3"><Button variant="ghost" size="sm" onClick={() => setExpanded(expanded === record.id ? null : record.id)}>{expanded === record.id ? 'Hide' : 'Expand'}</Button></td></tr>{expanded === record.id && <tr><td colSpan={4} className="bg-muted/20 p-3"><div className="space-y-2">{parseFindings(record).filter(finding => severity === 'all' || finding.severity === severity).map((finding: any, index: number) => <article key={`${finding.code}-${index}`} className={`rounded-lg border p-3 ${severityClass[finding.severity] || ''}`}><div className="flex flex-wrap items-center gap-2"><span className="text-xs font-semibold uppercase">{finding.severity}</span><strong>{finding.title}</strong><code className="text-xs text-muted-foreground">{finding.code}</code></div><p className="mt-2 text-sm">{finding.detail}</p><p className="mt-1 text-sm"><strong>建议：</strong>{finding.recommendation}</p>{finding.evidence !== undefined && <pre className="finding-evidence mt-2 overflow-auto rounded bg-muted p-2 text-xs">{JSON.stringify(finding.evidence, null, 2)}</pre>}</article>)}{!parseFindings(record).filter(finding => severity === 'all' || finding.severity === severity).length && <p className="text-sm text-muted-foreground">No findings in this filter</p>}</div></td></tr>}</React.Fragment>)}</tbody></table></div> : <p className="p-8 text-center text-sm text-muted-foreground">No inspections yet. Run a full inspection to establish a baseline.</p>}
  </section>;
}
