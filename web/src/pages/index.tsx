import React, { Suspense, lazy, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, AppWindow, ChevronLeft, ChevronRight, CircleGauge, Database, FileSearch, Layers3, Plus, RefreshCw, Settings, ShieldCheck, Zap } from 'lucide-react';
import { api } from '@/services/api';
import './style.less';
const IndexDetailPanel = lazy(() => import('@/features/indices').then(m => ({ default: m.IndexDetailPanel })));
const IndexStorageMap = lazy(() => import('@/features/indices').then(m => ({ default: m.IndexStorageMap })));
const ExplorerPanel = lazy(() => import('@/features/explorer').then(m => ({ default: m.ExplorerPanel })));
const InspectionPanel = lazy(() => import('@/features/inspections').then(m => ({ default: m.InspectionPanel })));
const DiagnosticsPanel = lazy(() => import('@/features/diagnostics').then(m => ({ default: m.DiagnosticsPanel })));
const DevToolsPanel = lazy(() => import('@/features/devtools').then(m => ({ default: m.DevToolsPanel })));
const PerformancePanel = lazy(() => import('@/features/performance').then(m => ({ default: m.PerformancePanel })));
const OfflineAnalysisPanel = lazy(() => import('@/features/offline-analysis').then(m => ({ default: m.OfflineAnalysisPanel })));
const SettingsPanel = lazy(() => import('@/features/settings').then(m => ({ default: m.SettingsPanel })));
const FeatureFallback = () => { const { t } = useTranslation('common'); return <div className="feature-loading" role="status">{t('Loading module…')}</div>; };
import { useSettingsStore } from '@/shared/store/settings';
import { formatNumber } from '@/shared/lib/format';
const VirtualIndexTable = lazy(() => import('@/shared/components/VirtualIndexTable').then(m => ({ default: m.VirtualIndexTable })));
import { Dialog } from '@/components/ui/dialog';
import { Input as ShadcnInput, PasswordInput } from '@/components/ui/input';
import { Button as ShadcnButton } from '@/components/ui/button';
import { SelectField } from '@/components/ui/select';
import { Card as UiCard, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge as UiBadge } from '@/components/ui/badge';


export default function Home() {
  const { t } = useTranslation('common');
  const queryClient = useQueryClient();
  const [clusterId, setClusterId] = useState<number | undefined>();
  const [active, setActive] = useState('overview');
  const language = useSettingsStore(state => state.language);
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  const themePreference = useSettingsStore(state => state.theme);
  const systemDark = typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const darkMode = themePreference === 'dark' || (themePreference === 'system' && systemDark);
  const layoutDensity = useSettingsStore(state => state.layout);
  const sidebarCollapsed = useSettingsStore(state => state.sidebarCollapsed);
  const setSidebarCollapsed = useSettingsStore(state => state.setSidebarCollapsed);
  const clustersQuery = useQuery({ queryKey: ['clusters'], queryFn: api.clusters });
  const clusters = clustersQuery.data ?? [];
  const overviewQuery = useQuery({ queryKey: ['cluster', clusterId, 'overview'], queryFn: () => api.overview(clusterId!), enabled: !!clusterId });
  const indicesQuery = useQuery({ queryKey: ['cluster', clusterId, 'indices'], queryFn: () => api.indices(clusterId!), enabled: !!clusterId });
  const overview = overviewQuery.data;
  const indices = indicesQuery.data ?? [];
  const [loading, setLoading] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [authType, setAuthType] = useState('none');
  const [testing, setTesting] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [inspectionFindings, setInspectionFindings] = useState<any[] | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<string | undefined>();

  const refreshClusters = async () => {
    try { const rows = await queryClient.fetchQuery({ queryKey: ['clusters'], queryFn: api.clusters, staleTime: 0 }); if (!clusterId && rows.length) setClusterId(rows[0].id); }
    catch (e: any) { toast.error(e.message); }
  };
  useEffect(() => { refreshClusters(); }, []);
  useEffect(() => { if (clustersQuery.error) toast.error(clustersQuery.error.message); }, [clustersQuery.error]);
  useEffect(() => { if (overviewQuery.error) toast.error(t('Cluster query failed: {{message}}', { message: overviewQuery.error.message })); }, [overviewQuery.error]);

  const submitWizard = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    try {
      setConnectionError(null);
      const formData = new FormData(formElement);
      const values: Record<string, unknown> = Object.fromEntries(formData.entries());
      values.insecure_skip_verify = formData.has('insecure_skip_verify');
      setTesting(true);
      const saved = await api.createCluster(values);
      setClusterId(saved.id);
      toast.success(t('Cluster connected and saved'));
      setWizardOpen(false); setAuthType('none'); formElement.reset();
      await queryClient.invalidateQueries({ queryKey: ['clusters'] });
    } catch (e: any) { const detail = String(e?.message || t('Unknown error')); const rejectedAuth = /cluster returned 401|cluster returned 403/i.test(detail); const message = rejectedAuth || e?.status === 401 || e?.status === 403 ? t('The cluster rejected the credentials or permissions. Check the authentication settings. Details: {{message}}', { message: detail }) : e?.status === 502 ? t('The cluster is reachable only intermittently or rejected the request. Check the endpoint, network, proxy and cluster availability, then retry. Details: {{message}}', { message: detail }) : t('Unable to connect. Check the endpoint and network, then retry. Details: {{message}}', { message: e?.message || t('Unknown error') }); setConnectionError(message); }
    finally { setTesting(false); }
  };

  const runInspection = async () => {
    if (!clusterId) return;
    setLoading(true);
    try { const result = await api.inspect(clusterId); setInspectionFindings(result.findings || []); }
    catch (e: any) { toast.error(e.message); }
    finally { setLoading(false); }
  };

  useEffect(() => { setLoading(overviewQuery.isFetching || indicesQuery.isFetching); }, [overviewQuery.isFetching, indicesQuery.isFetching]);

  const currentCluster = clusters.find(c => c.id === clusterId);
  const pageLabels: Record<string, string> = { overview: t('Overview'), indices: t('Indices'), explorer: t('Cluster Explorer'), shards: t('Shard Analyzer'), inspection: t('Inspections'), diagnostics: t('Diagnostics'), performance: t('Performance Analyzer'), 'offline-analysis': t('Offline Analysis'), devtools: t('DevTools'), settings: t('Global Settings') };
  const currentPageLabel = pageLabels[active] || t('Overview');

  const navigation = [
    { key: 'overview', label: t('Overview'), icon: CircleGauge },
    { key: 'indices', label: t('Indices'), icon: Database },
    { key: 'explorer', label: t('Cluster Explorer'), icon: Layers3 },
    { key: 'shards', label: t('Shard Analyzer'), icon: Database },
    { key: 'inspection', label: t('Inspections'), icon: Zap },
    { key: 'diagnostics', label: t('Diagnostics'), icon: ShieldCheck },
    { key: 'performance', label: t('Performance Analyzer'), icon: Zap },
    { key: 'offline-analysis', label: t('Offline Analysis'), icon: FileSearch },
    { key: 'devtools', label: t('DevTools'), icon: Settings },
    { key: 'settings', label: t('Settings'), icon: Settings },
  ];

  return <div className={`app-shell ${layoutDensity === 'compact' ? 'layout-compact' : ''} ${darkMode ? 'theme-dark dark' : ''}`}>
    <aside className={`app-sider ${sidebarCollapsed ? 'is-collapsed' : ''}`} style={{ width: sidebarCollapsed ? 72 : 248 }}>
      <div className={`brand ${sidebarCollapsed ? 'brand-collapsed' : ''}`}>
        <div className="brand-mark"><ShieldCheck size={19} /></div>
        {!sidebarCollapsed && <div><b>{t('Inspect')}</b><small>{t('Cluster observability')}</small></div>}
      </div>
      <div className="side-label">{sidebarCollapsed ? t('MENU') : t('WORKSPACE')}</div>
      <nav className="app-menu" aria-label={t("Workspace navigation")}>
        {navigation.map(({ key, label, icon: Icon }) => <button key={key} type="button" title={sidebarCollapsed ? label : undefined} aria-current={active === key ? 'page' : undefined} className={`app-menu-item ${active === key ? 'is-selected' : ''}`} onClick={() => setActive(key)}><span className={`app-menu-icon app-menu-icon-${key}`}><Icon size={16} strokeWidth={1.9}/></span>{!sidebarCollapsed && <span>{label}</span>}</button>)}
      </nav>
      {!sidebarCollapsed && <>
        <div className="side-label cluster-label">{t('CONNECTIONS')} <ShadcnButton variant="ghost" size="sm" className="side-add-cluster" aria-label={t('Add cluster')} onClick={() => {setAuthType('none');setConnectionError(null);setWizardOpen(true);}}><Plus size={15}/></ShadcnButton></div>
        <div className="cluster-list">{clusters.map(c => <button key={c.id} type="button" className={`cluster-item ${clusterId===c.id?'selected':''}`} onClick={() => {setClusterId(c.id);setActive('overview');setSelectedIndex(undefined)}}><span className="cluster-dot"/><span className="cluster-name">{c.name}</span><span className="cluster-version">{c.version || ''}</span></button>)}{!clusters.length && <span className="empty-hint">{t('No clusters connected')}</span>}</div>
      </>}
      <div className={`sider-bottom ${sidebarCollapsed ? 'sider-bottom-collapsed' : ''}`}>
        {!sidebarCollapsed && <span className="copyright">© {new Date().getFullYear()} Inspect</span>}
      </div>
    </aside>
    <div className="app-main">
      <div className="topbar">
        <div className="topbar-navigation">
          <ShadcnButton variant="ghost" className="sidebar-toggle" onClick={() => setSidebarCollapsed(!sidebarCollapsed)} aria-label={sidebarCollapsed ? t("Expand sidebar") : t("Collapse sidebar")}>{sidebarCollapsed ? <ChevronRight/> : <ChevronLeft/>}</ShadcnButton>
          <div className="app-breadcrumb"><button type="button" onClick={() => setActive('overview')}>{t('Workspace')}</button><span>/</span>{active !== 'settings' && <><span>{currentCluster?.name || 'Cluster'}</span><span>/</span></>}<strong>{currentPageLabel}</strong></div>
        </div>
        <div className="topbar-actions">
          {currentCluster ? <div className="cluster-context">
            <span className="cluster-context-dot" />
            <div className="cluster-context-copy"><b>{currentCluster.name}</b><span>{currentCluster.distribution || 'Search engine'}{currentCluster.version ? ` · ${currentCluster.version}` : ''}</span></div>
          </div> : <UiBadge variant="secondary" className="connection-state">{t('NO CLUSTER')}</UiBadge>}
          <ShadcnButton variant="outline" className="topbar-refresh" onClick={() => {refreshClusters(); if(clusterId) {queryClient.invalidateQueries({queryKey:['cluster',clusterId]});}}}><RefreshCw size={15}/>{t('Refresh')}</ShadcnButton>
          <ShadcnButton onClick={() => {setAuthType('none');setConnectionError(null);setWizardOpen(true);}}><Plus size={15}/>{t('Add cluster')}</ShadcnButton>
        </div>
      </div>
    <main className="main-content">
      {!clusters.length && active !== 'settings' ? <div className="welcome"><div className="welcome-icon"><AppWindow size={28}/></div><h2>{t('Your clusters, understood.')}</h2><p className="welcome-description">{t('Connect an Elasticsearch, OpenSearch, or Easysearch cluster to begin inspecting its health and performance.')}</p><ShadcnButton size="lg" onClick={() => {setAuthType('none');setConnectionError(null);setWizardOpen(true);}}><Plus size={18}/>{t('Connect your first cluster')}</ShadcnButton></div> : <div className="page-content" aria-busy={loading}>
        <div className="page-heading"><div><h2>{active==='overview'?t("Cluster overview"):active==='indices'?t("Index explorer"):active==='explorer'?t('Cluster Explorer'):active==='shards'?t('Shard Analyzer'):active==='inspection'?t("Cluster inspections"):active==='diagnostics'?t("Cluster diagnostics"):active==='performance'?t("Cluster performance"):active==='offline-analysis'?t("Export evidence and analyze GC logs"):t("Guided DevTools")}</h2><p className="page-subtitle">{active === 'settings' ? t("Application preferences and connection defaults") : (overview?.distribution || currentCluster?.distribution || 'Elasticsearch')} {t("workspace")}</p></div>{active==='inspection' && <ShadcnButton onClick={runInspection}><Zap size={16}/>{t('Run inspection')}</ShadcnButton>}</div>
        {active==='overview' && <>
          <div className="overview-stat-grid">{[
            [t("Nodes"), overview?.nodes, t("Cluster members")],
            [t('Indices'), overview?.indices, t("Open indices")],
            [t("Shards"), overview?.shards, t('{{count}} unassigned', { count: overview?.unassigned_shards || 0 })],
            [t("Documents"), formatNumber(overview?.docs || 0), t("Across all indices")],
          ].map(([label, value, hint]) => <UiCard key={String(label)} className="overview-stat-card"><CardContent className="overview-stat-content"><span>{label}</span><strong>{value ?? '—'}</strong><small>{hint}</small></CardContent></UiCard>)}</div>
          <div className="overview-main-grid">
            <UiCard><CardHeader><div className="overview-card-heading"><CardTitle>{t('Cluster health')}</CardTitle><UiBadge variant={overview?.status === 'green' ? 'success' : overview?.status === 'yellow' ? 'warning' : 'destructive'}>{overview?.status || 'unknown'}</UiBadge></div></CardHeader><CardContent>
              <div className="overview-progress-grid"><div><div className="metric-label">{t("JVM heap usage")} <b>{overview?.heap_percent || 0}%</b></div><div className="metric-track"><span style={{width: `${Math.min(100, overview?.heap_percent || 0)}%`}} className={(overview?.heap_percent || 0) >= 80 ? 'is-warning' : ''}/></div></div><div><div className="metric-label">{t("Disk usage")} <b>{overview?.disk_percent || 0}%</b></div><div className="metric-track"><span style={{width: `${Math.min(100, overview?.disk_percent || 0)}%`}} className={(overview?.disk_percent || 0) >= 90 ? 'is-warning' : ''}/></div></div></div>
              <div className="health-grid"><div><small>{t('Active shards')}</small><b>{overview?.active_shards ?? '—'}</b></div><div><small>{t('Relocating')}</small><b>{overview?.relocating_shards ?? '—'}</b></div><div><small>{t('Initializing')}</small><b>{overview?.initializing_shards ?? '—'}</b></div><div><small>{t('Data nodes')}</small><b>{overview?.data_nodes ?? '—'}</b></div></div>
            </CardContent></UiCard>
            <UiCard className="inspection-card"><CardHeader><div className="quick-icon"><Zap size={18}/></div><CardTitle>{t('Inspection quick start')}</CardTitle></CardHeader><CardContent className="inspection-card-content"><h4>{t('Find the cause, not just the symptom.')}</h4><p>{t('Run checks for JVM pressure, shard sizing, disk watermarks, cluster allocation and index hygiene.')}</p><ShadcnButton className="overview-inspection-button" onClick={runInspection}>{t('Run cluster inspection')}</ShadcnButton></CardContent></UiCard>
          </div>
          <Suspense fallback={<FeatureFallback/>}><IndexStorageMap clusterId={clusterId!} indices={indices}/></Suspense>
          <UiCard className="table-card"><CardHeader><div className="overview-card-heading"><CardTitle>{t('Largest indices')}</CardTitle><ShadcnButton variant="link" onClick={()=>setActive('indices')}>{t('View all indices →')}</ShadcnButton></div></CardHeader><CardContent><Suspense fallback={<FeatureFallback/>}><VirtualIndexTable data={[...indices].sort((a,b)=>b.store_bytes-a.store_bytes).slice(0,5)} height={260} compact/></Suspense></CardContent></UiCard>
        </>}
        {active==='indices' && <>
          <Suspense fallback={<FeatureFallback/>}><IndexStorageMap clusterId={clusterId!} indices={indices}/></Suspense>
          <UiCard className="table-card"><CardHeader><CardTitle>{t("Indices")}</CardTitle></CardHeader><CardContent><Suspense fallback={<FeatureFallback/>}><VirtualIndexTable data={indices} onSelect={record => setSelectedIndex(record.name)} compact={layoutDensity === 'compact'}/></Suspense>{selectedIndex && <div className="virtual-index-detail"><div className="virtual-index-detail-heading"><strong>{selectedIndex}</strong><ShadcnButton variant="ghost" onClick={() => setSelectedIndex(undefined)}>{t('Close')}</ShadcnButton></div><Suspense fallback={<FeatureFallback/>}><IndexDetailPanel clusterId={clusterId!} name={selectedIndex}/></Suspense></div>}</CardContent></UiCard>
        </>}
        {active==='explorer' && <Suspense fallback={<FeatureFallback/>}><ExplorerPanel clusterId={clusterId!} mode="cluster"/></Suspense>}
        {active==='shards' && <Suspense fallback={<FeatureFallback/>}><ExplorerPanel clusterId={clusterId!} mode="shards"/></Suspense>}
        {active==='inspection' && <Suspense fallback={<FeatureFallback/>}><InspectionPanel clusterId={clusterId!} onRun={runInspection}/></Suspense>}
        {active==='diagnostics' && <Suspense fallback={<FeatureFallback/>}><DiagnosticsPanel clusterId={clusterId!}/></Suspense> }
        {active==='performance' && <Suspense fallback={<FeatureFallback/>}><PerformancePanel clusterId={clusterId!}/></Suspense> }
        {active==='offline-analysis' && currentCluster && <Suspense fallback={<FeatureFallback/>}><OfflineAnalysisPanel cluster={currentCluster}/></Suspense>}
        {active==='devtools' && <Suspense fallback={<FeatureFallback/>}><DevToolsPanel clusterId={clusterId!}/></Suspense>}
        {active==='settings' && <Suspense fallback={<FeatureFallback/>}><SettingsPanel/></Suspense>}
      </div>}
    </main></div>
    <Dialog.Root open={inspectionFindings !== null} onOpenChange={open => { if (!open) setInspectionFindings(null); }}>
      <Dialog.Portal><Dialog.Backdrop className="dialog-overlay"/><Dialog.Popup className="cluster-dialog inspection-dialog">
        <Dialog.Title className="cluster-dialog-title">{t('Inspection completed')}</Dialog.Title>
        <Dialog.Description className="wizard-intro">{t('Findings from the latest cluster inspection.')}</Dialog.Description>
        <div className="inspection-findings">{(inspectionFindings || []).length ? inspectionFindings?.map((finding, index) => <div key={`${finding.title}-${index}`} className={`inspection-finding severity-${finding.severity || 'info'}`}><strong>{t(finding.title)}</strong><p>{finding.detail}</p></div>) : <p>{t('No findings were reported.')}</p>}</div>
        <div className="cluster-dialog-actions"><ShadcnButton onClick={() => setInspectionFindings(null)}>{t('Close')}</ShadcnButton></div>
        <Dialog.Close className="dialog-close" aria-label={t('Close')}>×</Dialog.Close>
      </Dialog.Popup></Dialog.Portal>
    </Dialog.Root>
    <Dialog.Root open={wizardOpen} onOpenChange={open => { if (!testing) setWizardOpen(open); }}>
      <Dialog.Portal><Dialog.Backdrop className="dialog-overlay"/><Dialog.Popup className="cluster-dialog">
        <Dialog.Title className="cluster-dialog-title">{t('Connect a cluster')}</Dialog.Title>
        <Dialog.Description className="wizard-intro">{t('Connect to an Elasticsearch, OpenSearch, or Easysearch cluster. Credentials are stored locally in your SQLite database.')}</Dialog.Description>
        <form onSubmit={submitWizard} className="cluster-connect-form">
          <label>{t('Connection name')}<ShadcnInput name="name" placeholder={t('Production cluster')} required /></label>
          <label>{t('Search engine')}<SelectField name="engine" defaultValue="auto" options={[{value:"auto",label:t('Auto detect')},{value:"elasticsearch",label:t('Elasticsearch')},{value:"opensearch",label:t('OpenSearch')},{value:"easysearch",label:t('Easysearch')}]} /></label>
          <label>{t('Endpoint URL')}<ShadcnInput name="endpoint" type="url" placeholder="https://search.example.com:9200" required /></label>
          <label>{t('Authentication')}<SelectField name="auth_type" value={authType} onValueChange={setAuthType} options={[{value:"none",label:t('No Authorization')},{value:"basic",label:t('Basic Auth')},{value:"api_key",label:t('API Key')}]} /></label>
          {authType === 'basic' && <><label>{t('Username')}<ShadcnInput name="username" autoComplete="off" required /></label><label>{t('Password')}<PasswordInput name="password" autoComplete="new-password" showLabel={t('Show password')} hideLabel={t('Hide password')} required /></label></>}
          {authType === 'api_key' && <label>{t('API Key')}<PasswordInput name="api_key" autoComplete="new-password" showLabel={t('Show password')} hideLabel={t('Hide password')} required /></label>}
          <label className="tls-option"><input name="insecure_skip_verify" type="checkbox"/> {t("Skip TLS certificate verification")}</label>
          {connectionError && <div className="connection-error" role="alert"><AlertTriangle size={18}/><div><strong>{t('Connection failed')}</strong><p>{connectionError}</p><span>{t('No cluster was saved. Correct the settings and retry.')}</span></div></div>}
          <div className="cluster-dialog-actions"><Dialog.Close render={<ShadcnButton type="button" variant="outline" disabled={testing}>{t('Cancel')}</ShadcnButton>} /><ShadcnButton type="submit" disabled={testing}>{testing ? t("Connecting…") : t("Test & connect")}</ShadcnButton></div>
        </form>
        <Dialog.Close className="dialog-close" aria-label={t('Close')}>×</Dialog.Close>
      </Dialog.Popup></Dialog.Portal>
    </Dialog.Root>
  </div>;
}
