import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useWorkspaceStore } from '@/shared/store/workspace';
import { Alert, Breadcrumb, Button, Card, Col, Form, Input, Layout, Menu, Modal, Progress, Row, Select, Space, Spin, Statistic, Switch, Table, Tag, Tooltip, Typography, message } from 'antd';
import { AppstoreOutlined, ClusterOutlined, DatabaseOutlined, DashboardOutlined, FileSearchOutlined, MenuFoldOutlined, MenuUnfoldOutlined, PlusOutlined, ReloadOutlined, SafetyCertificateOutlined, SettingOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { api, type IndexInfo } from '@/services/api';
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
const FeatureFallback = () => <div className="feature-loading" role="status">Loading module…</div>;
import { useSettingsStore } from '@/shared/store/settings';
import { formatBytes, formatNumber } from '@/shared/lib/format';

const { Sider, Content } = Layout;
const { Title, Text } = Typography;

export default function Home() {
  const queryClient = useQueryClient();
  const clusterId = useWorkspaceStore(state => state.clusterId);
  const setClusterId = useWorkspaceStore(state => state.setClusterId);
  const active = useWorkspaceStore(state => state.activePage);
  const themePreference = useSettingsStore(state => state.theme);
  const systemDark = typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const darkMode = themePreference === 'dark' || (themePreference === 'system' && systemDark);
  const layoutDensity = useSettingsStore(state => state.layout);
  const sidebarCollapsed = useSettingsStore(state => state.sidebarCollapsed);
  const setSidebarCollapsed = useSettingsStore(state => state.setSidebarCollapsed);
  const setActive = useWorkspaceStore(state => state.setActivePage);
  const clustersQuery = useQuery({ queryKey: ['clusters'], queryFn: api.clusters });
  const clusters = clustersQuery.data ?? [];
  const overviewQuery = useQuery({ queryKey: ['cluster', clusterId, 'overview'], queryFn: () => api.overview(clusterId!), enabled: !!clusterId });
  const indicesQuery = useQuery({ queryKey: ['cluster', clusterId, 'indices'], queryFn: () => api.indices(clusterId!), enabled: !!clusterId });
  const overview = overviewQuery.data;
  const indices = indicesQuery.data ?? [];
  const [loading, setLoading] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [form] = Form.useForm();
  const [testing, setTesting] = useState(false);
  const [search, setSearch] = useState('');
  const [visibleColumns, setVisibleColumns] = useState(['name', 'health', 'primaries', 'replicas', 'docs', 'field_count', 'store_bytes']);

  const refreshClusters = async () => {
    try { const rows = await queryClient.fetchQuery({ queryKey: ['clusters'], queryFn: api.clusters, staleTime: 0 }); if (!clusterId && rows.length) setClusterId(rows[0].id); }
    catch (e: any) { message.error(e.message); }
  };
  useEffect(() => { refreshClusters(); }, []);
  useEffect(() => { if (clustersQuery.error) message.error(clustersQuery.error.message); }, [clustersQuery.error]);
  useEffect(() => { if (overviewQuery.error) message.error(`Cluster query failed: ${overviewQuery.error.message}`); }, [overviewQuery.error]);

  const submitWizard = async () => {
    try {
      const values = await form.validateFields();
      setTesting(true);
      const saved = await api.createCluster(values);
      setClusterId(saved.id);
      message.success('Cluster connected and saved');
      setWizardOpen(false); form.resetFields();
      await queryClient.invalidateQueries({ queryKey: ['clusters'] });
    } catch (e: any) { if (e?.errorFields) return; message.error(e.message || 'Unable to connect'); }
    finally { setTesting(false); }
  };

  const runInspection = async () => {
    if (!clusterId) return;
    setLoading(true);
    try { const result = await api.inspect(clusterId); Modal.info({ title: 'Inspection completed', width: 680, content: <div>{(result.findings || []).map((f: any, i: number) => <Alert key={i} style={{ marginBottom: 8 }} type={f.severity === 'critical' ? 'error' : f.severity === 'warning' ? 'warning' : 'info'} showIcon message={f.title} description={f.detail} />)}</div> }); }
    catch (e: any) { message.error(e.message); }
    finally { setLoading(false); }
  };

  useEffect(() => { setLoading(overviewQuery.isFetching || indicesQuery.isFetching); }, [overviewQuery.isFetching, indicesQuery.isFetching]);

  const filteredIndices = useMemo(() => indices.filter(i => i.name.toLowerCase().includes(search.toLowerCase())), [indices, search]);
  const allColumns = [
    { key: 'name', title: 'Index', dataIndex: 'name', sorter: (a: IndexInfo,b: IndexInfo) => a.name.localeCompare(b.name), render: (v: string) => <Text strong>{v}</Text> },
    { key: 'health', title: 'Health', dataIndex: 'health', sorter: (a: IndexInfo,b: IndexInfo) => a.health.localeCompare(b.health), render: (v: string) => <Tag color={v === 'green' ? 'success' : v === 'yellow' ? 'warning' : 'error'}>{v}</Tag> },
    { key: 'primaries', title: 'Primary shards', dataIndex: 'primaries', sorter: (a: IndexInfo,b: IndexInfo) => a.primaries-b.primaries },
    { key: 'replicas', title: 'Replicas', dataIndex: 'replicas', sorter: (a: IndexInfo,b: IndexInfo) => a.replicas-b.replicas },
    { key: 'docs', title: 'Documents', dataIndex: 'docs', sorter: (a: IndexInfo,b: IndexInfo) => a.docs-b.docs },
    { key: 'field_count', title: 'Fields', dataIndex: 'field_count', sorter: (a: IndexInfo,b: IndexInfo) => a.field_count-b.field_count, render: (v: number) => v ?? '—' },
    { key: 'deleted_docs', title: 'Deleted docs', dataIndex: 'deleted_docs', sorter: (a: IndexInfo,b: IndexInfo) => a.deleted_docs-b.deleted_docs },
    { key: 'store_bytes', title: 'Store size', dataIndex: 'store_bytes', sorter: (a: IndexInfo,b: IndexInfo) => a.store_bytes-b.store_bytes, render: (v: number) => formatBytes(v) },
    { key: 'primary_store_bytes', title: 'Primary size', dataIndex: 'primary_store_bytes', sorter: (a: IndexInfo,b: IndexInfo) => a.primary_store_bytes-b.primary_store_bytes, render: (v: number) => formatBytes(v) },
  ];
  const columns = allColumns.filter(c => visibleColumns.includes(c.key));
  const currentCluster = clusters.find(c => c.id === clusterId);
  const pageLabels: Record<string, string> = { overview: 'Overview', indices: 'Indices', explorer: 'Cluster Explorer', shards: 'Shard Analyzer', inspection: 'Inspections', diagnostics: 'Diagnostics', performance: 'Performance Analyzer', 'offline-analysis': 'Offline Analysis', devtools: 'DevTools', settings: 'Global Settings' };
  const currentPageLabel = pageLabels[active] || 'Overview';

  return <Layout className={`app-shell ${layoutDensity === 'compact' ? 'layout-compact' : ''} ${darkMode ? 'theme-dark' : ''}`}>
    <Sider width={sidebarCollapsed ? 72 : 248} collapsed={sidebarCollapsed} collapsedWidth={72} theme="light" className={`app-sider ${sidebarCollapsed ? 'is-collapsed' : ''}`} trigger={null}>
      <div className={`brand ${sidebarCollapsed ? 'brand-collapsed' : ''}`}>
        <div className="brand-mark"><SafetyCertificateOutlined /></div>
        {!sidebarCollapsed && <div><b>ESInspector</b><small>Cluster observability</small></div>}
      </div>
      <div className="side-label">{sidebarCollapsed ? 'MENU' : 'WORKSPACE'}</div>
      <Menu className="app-menu" mode="inline" inlineCollapsed={sidebarCollapsed} selectedKeys={[active]} onClick={({key}) => setActive(key)} items={[
        {key:'overview', icon:<DashboardOutlined/>, label:'Overview'},
        {key:'indices', icon:<DatabaseOutlined/>, label:'Indices'},
        {key:'explorer', icon:<ClusterOutlined/>, label:'Cluster Explorer'},
        {key:'shards', icon:<DatabaseOutlined/>, label:'Shard Analyzer'},
        {key:'inspection', icon:<ThunderboltOutlined/>, label:'Inspections'},
        {key:'diagnostics', icon:<SafetyCertificateOutlined/>, label:'Diagnostics'},
        {key:'performance', icon:<ThunderboltOutlined/>, label:'Performance Analyzer'},
        {key:'offline-analysis', icon:<FileSearchOutlined/>, label:'Offline Analysis'},
        {key:'devtools', icon:<SettingOutlined/>, label:'DevTools'},
        {key:'settings', icon:<SettingOutlined/>, label:'Settings'},
      ]}/>
      {!sidebarCollapsed && <>
        <div className="side-label cluster-label">CONNECTIONS <Button type="text" size="small" icon={<PlusOutlined/>} onClick={() => {form.resetFields();setWizardOpen(true);}} /></div>
        <div className="cluster-list">{clusters.map(c => <div key={c.id} className={`cluster-item ${clusterId===c.id?'selected':''}`} onClick={() => {setClusterId(c.id);setActive('overview')}}><span className="cluster-dot"/><span className="cluster-name">{c.name}</span><span className="cluster-version">{c.version || ''}</span></div>)}{!clusters.length && <Text type="secondary" className="empty-hint">No clusters connected</Text>}</div>
      </>}
      <div className={`sider-bottom ${sidebarCollapsed ? 'sider-bottom-collapsed' : ''}`}>
        <Tooltip title={sidebarCollapsed ? 'Settings' : undefined}><SettingOutlined onClick={()=>setActive('settings')} /></Tooltip>
        {!sidebarCollapsed && <span className="settings-shortcut" onClick={()=>setActive('settings')}>Settings</span>}
        <Tooltip title={`© ${new Date().getFullYear()} ESInspector. All rights reserved.`}><span className="copyright">{sidebarCollapsed ? '©' : `© ${new Date().getFullYear()} ESInspector`}</span></Tooltip>
      </div>
    </Sider>
    <Layout>
      <div className="topbar">
        <div className="topbar-navigation">
          <Tooltip title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            <Button type="text" className="sidebar-toggle" icon={sidebarCollapsed ? <MenuUnfoldOutlined/> : <MenuFoldOutlined/>} onClick={() => setSidebarCollapsed(!sidebarCollapsed)} aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} />
          </Tooltip>
          <Breadcrumb items={[
            { title: <span className="breadcrumb-root" onClick={() => setActive('overview')}>Workspace</span> },
            ...(active === 'settings' ? [] : [{ title: currentCluster?.name || 'Cluster' }]),
            { title: currentPageLabel },
          ]} />
        </div>
        <div className="topbar-actions">
          {currentCluster ? <div className="cluster-context">
            <span className="cluster-context-dot" />
            <div className="cluster-context-copy"><b>{currentCluster.name}</b><span>{currentCluster.distribution || 'Elasticsearch'}{currentCluster.version ? ` · ${currentCluster.version}` : ''}</span></div>
          </div> : <Tag className="connection-state">NO CLUSTER</Tag>}
          <Button className="topbar-refresh" icon={<ReloadOutlined/>} onClick={() => {refreshClusters(); if(clusterId) {queryClient.invalidateQueries({queryKey:['cluster',clusterId]});}}}>Refresh</Button>
          <Button type="primary" icon={<PlusOutlined/>} onClick={() => setWizardOpen(true)}>Add cluster</Button>
        </div>
      </div>
    <Content className="main-content">
      {!clusters.length && active !== 'settings' ? <div className="welcome"><div className="welcome-icon"><AppstoreOutlined/></div><Title level={2}>Your clusters, understood.</Title><Text type="secondary">Connect an Elasticsearch, OpenSearch, or Easysearch cluster to begin inspecting its health and performance.</Text><Button type="primary" size="large" icon={<PlusOutlined/>} onClick={() => setWizardOpen(true)}>Connect your first cluster</Button></div> : <Spin spinning={loading}>
        <div className="page-heading"><div><Title level={2}>{active==='overview'?'Cluster overview':active==='indices'?'Index explorer':active==='explorer'?'Cluster Explorer':active==='shards'?'Shard Analyzer':active==='inspection'?'Cluster inspections':active==='diagnostics'?'Cluster diagnostics':active==='performance'?'Cluster performance':active==='offline-analysis'?'Export evidence and analyze GC logs':'Guided DevTools'}</Title><Text type="secondary">{active === 'settings' ? 'Application preferences and connection defaults' : (overview?.distribution || currentCluster?.distribution || 'Elasticsearch')} workspace</Text></div>{active==='inspection' && <Button type="primary" icon={<ThunderboltOutlined/>} onClick={runInspection}>Run inspection</Button>}</div>
        {active==='overview' && <>
          <Row gutter={[16,16]} className="stat-row">{[
            ['Nodes',overview?.nodes,'Cluster members'],['Indices',overview?.indices,'Open indices'],['Shards',overview?.shards,`${overview?.unassigned_shards || 0} unassigned`],['Documents',formatNumber(overview?.docs || 0),'Across all indices'],
          ].map(([label,value,hint])=><Col xs={24} sm={12} xl={6} key={String(label)}><Card className="stat-card"><Statistic title={String(label)} value={value as any} /><Text type="secondary">{hint}</Text></Card></Col>)}</Row>
          <Row gutter={[16,16]}><Col xs={24} xl={14}><Card title="Cluster health" extra={<Tag color={overview?.status==='green'?'success':overview?.status==='yellow'?'warning':'error'}>{overview?.status || 'unknown'}</Tag>}><Row gutter={16}><Col span={12}><div className="metric-label">JVM heap usage</div><Progress percent={overview?.heap_percent || 0} status={(overview?.heap_percent || 0)>=90?'exception':'normal'} strokeColor={(overview?.heap_percent || 0)>=80?'#d97706':undefined}/></Col><Col span={12}><div className="metric-label">Disk usage</div><Progress percent={overview?.disk_percent || 0} status={(overview?.disk_percent || 0)>=90?'exception':'normal'}/></Col></Row><div className="health-grid"><div><small>Active shards</small><b>{overview?.active_shards ?? '—'}</b></div><div><small>Relocating</small><b>{overview?.relocating_shards ?? '—'}</b></div><div><small>Initializing</small><b>{overview?.initializing_shards ?? '—'}</b></div><div><small>Data nodes</small><b>{overview?.data_nodes ?? '—'}</b></div></div></Card></Col><Col xs={24} xl={10}><Card title="Inspection quick start" className="inspection-card"><div className="quick-icon"><ThunderboltOutlined/></div><Title level={4}>Find the cause, not just the symptom.</Title><Text type="secondary">Run checks for JVM pressure, shard sizing, disk watermarks, cluster allocation and index hygiene.</Text><Button type="primary" block onClick={runInspection}>Run cluster inspection</Button></Card></Col></Row>
          <Suspense fallback={<FeatureFallback/>}><IndexStorageMap clusterId={clusterId!} indices={indices}/></Suspense>
          <Card title="Largest indices" className="table-card" extra={<Button type="link" onClick={()=>setActive('indices')}>View all indices →</Button>}><Table rowKey="name" size="middle" pagination={{pageSize:5}} dataSource={[...indices].sort((a,b)=>b.store_bytes-a.store_bytes).slice(0,5)} columns={columns.slice(0,6)} locale={{emptyText:'No index data'}}/></Card>
        </>}
        {active==='indices' && <>
          <Suspense fallback={<FeatureFallback/>}><IndexStorageMap clusterId={clusterId!} indices={indices}/></Suspense>
          <Card className="table-card" title="Indices" extra={<Space><Input.Search placeholder="Filter indices" allowClear value={search} onChange={e=>setSearch(e.target.value)} style={{width:220}}/><Select mode="multiple" maxTagCount="responsive" value={visibleColumns} onChange={setVisibleColumns} style={{minWidth:210}} options={allColumns.map(c=>({label:c.title,value:c.key}))}/></Space>}><Table rowKey="name" dataSource={filteredIndices} columns={columns} scroll={{x:true}} pagination={{pageSize:20,showSizeChanger:true}} expandable={{expandedRowRender:(record:IndexInfo)=><Suspense fallback={<FeatureFallback/>}><IndexDetailPanel clusterId={clusterId!} name={record.name}/></Suspense>}}/></Card>
        </>}
        {active==='explorer' && <Suspense fallback={<FeatureFallback/>}><ExplorerPanel clusterId={clusterId!} mode="cluster"/></Suspense>}
        {active==='shards' && <Suspense fallback={<FeatureFallback/>}><ExplorerPanel clusterId={clusterId!} mode="shards"/></Suspense>}
        {active==='inspection' && <Suspense fallback={<FeatureFallback/>}><InspectionPanel clusterId={clusterId!} onRun={runInspection}/></Suspense>}
        {active==='diagnostics' && <Suspense fallback={<FeatureFallback/>}><DiagnosticsPanel clusterId={clusterId!}/></Suspense> }
        {active==='performance' && <Suspense fallback={<FeatureFallback/>}><PerformancePanel clusterId={clusterId!}/></Suspense> }
        {active==='offline-analysis' && currentCluster && <Suspense fallback={<FeatureFallback/>}><OfflineAnalysisPanel cluster={currentCluster}/></Suspense>}
        {active==='devtools' && <Suspense fallback={<FeatureFallback/>}><DevToolsPanel clusterId={clusterId!}/></Suspense>}
        {active==='settings' && <Suspense fallback={<FeatureFallback/>}><SettingsPanel/></Suspense>}
      </Spin>}
    </Content></Layout>
    <Modal title="Connect a cluster" open={wizardOpen} onCancel={()=>{setWizardOpen(false);}} onOk={submitWizard} okText="Test & connect" confirmLoading={testing} width={560} destroyOnClose>
      <div className="wizard-intro">Connect to an Elasticsearch-compatible cluster. Credentials are stored locally in your SQLite database.</div>
      <Form form={form} layout="vertical" initialValues={{auth_type:'none'}}><Form.Item name="name" label="Connection name" rules={[{required:true}]}><Input placeholder="Production cluster"/></Form.Item><Form.Item name="endpoint" label="Endpoint URL" rules={[{required:true},{type:'url',message:'Enter a valid URL'}]}><Input placeholder="https://es.example.com:9200"/></Form.Item><Form.Item name="auth_type" label="Authentication"><Select options={[{label:'No Authorization',value:'none'},{label:'Basic Auth',value:'basic'},{label:'API Key',value:'api_key'}]}/></Form.Item><Form.Item noStyle shouldUpdate>{({getFieldValue})=>getFieldValue('auth_type')==='basic'?<><Form.Item name="username" label="Username" rules={[{required:true}]}><Input autoComplete="off"/></Form.Item><Form.Item name="password" label="Password" rules={[{required:true}]}><Input.Password autoComplete="new-password"/></Form.Item></>:getFieldValue('auth_type')==='api_key'?<Form.Item name="api_key" label="API Key" rules={[{required:true}]}><Input.Password autoComplete="new-password"/></Form.Item>:null}</Form.Item><Form.Item name="insecure_skip_verify" valuePropName="checked" label="Skip TLS certificate verification"><Switch checkedChildren="Skip" unCheckedChildren="Verify"/></Form.Item></Form>
    </Modal>
  </Layout>;
}
