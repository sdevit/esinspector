import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, Col, Empty, Form, Input, Layout, Menu, Modal, Progress, Row, Select, Space, Spin, Statistic, Switch, Table, Tag, Typography, message } from 'antd';
import { AppstoreOutlined, ClusterOutlined, DatabaseOutlined, DashboardOutlined, PlusOutlined, ReloadOutlined, SafetyCertificateOutlined, SettingOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { api, type Cluster, type IndexInfo, type Overview } from '@/services/api';
import './style.less';

const { Sider, Content } = Layout;
const { Title, Text } = Typography;

export default function Home() {
  const [clusters, setClusters] = useState<Cluster[]>([]);
  const [clusterId, setClusterId] = useState<number>();
  const [overview, setOverview] = useState<Overview>();
  const [indices, setIndices] = useState<IndexInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(0);
  const [form] = Form.useForm();
  const [testing, setTesting] = useState(false);
  const [connection, setConnection] = useState<any>();
  const [active, setActive] = useState('overview');
  const [search, setSearch] = useState('');
  const [visibleColumns, setVisibleColumns] = useState(['name', 'health', 'primaries', 'replicas', 'docs', 'store_bytes']);

  const refreshClusters = async () => {
    try { const rows = await api.clusters(); setClusters(rows); if (!clusterId && rows.length) setClusterId(rows[0].id); }
    catch (e: any) { message.error(e.message); }
  };
  useEffect(() => { refreshClusters(); }, []);
  useEffect(() => {
    if (!clusterId) { setOverview(undefined); setIndices([]); return; }
    let alive = true; setLoading(true);
    Promise.all([api.overview(clusterId), api.indices(clusterId)])
      .then(([o, i]) => { if (alive) { setOverview(o); setIndices(i); } })
      .catch((e: any) => { if (alive) message.error(`Cluster query failed: ${e.message}`); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [clusterId]);

  const submitWizard = async () => {
    try {
      const values = await form.validateFields();
      setTesting(true);
      const saved = await api.createCluster(values);
      setClusterId(saved.id);
      message.success('Cluster connected and saved');
      setWizardOpen(false); setWizardStep(0); form.resetFields(); setConnection(undefined);
      await refreshClusters();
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

  const filteredIndices = useMemo(() => indices.filter(i => i.name.toLowerCase().includes(search.toLowerCase())), [indices, search]);
  const allColumns = [
    { key: 'name', title: 'Index', dataIndex: 'name', sorter: (a: IndexInfo,b: IndexInfo) => a.name.localeCompare(b.name), render: (v: string) => <Text strong>{v}</Text> },
    { key: 'health', title: 'Health', dataIndex: 'health', sorter: (a: IndexInfo,b: IndexInfo) => a.health.localeCompare(b.health), render: (v: string) => <Tag color={v === 'green' ? 'success' : v === 'yellow' ? 'warning' : 'error'}>{v}</Tag> },
    { key: 'primaries', title: 'Primary shards', dataIndex: 'primaries', sorter: (a: IndexInfo,b: IndexInfo) => a.primaries-b.primaries },
    { key: 'replicas', title: 'Replicas', dataIndex: 'replicas', sorter: (a: IndexInfo,b: IndexInfo) => a.replicas-b.replicas },
    { key: 'docs', title: 'Documents', dataIndex: 'docs', sorter: (a: IndexInfo,b: IndexInfo) => a.docs-b.docs },
    { key: 'deleted_docs', title: 'Deleted docs', dataIndex: 'deleted_docs', sorter: (a: IndexInfo,b: IndexInfo) => a.deleted_docs-b.deleted_docs },
    { key: 'store_bytes', title: 'Store size', dataIndex: 'store_bytes', sorter: (a: IndexInfo,b: IndexInfo) => a.store_bytes-b.store_bytes, render: (v: number) => formatBytes(v) },
    { key: 'primary_store_bytes', title: 'Primary size', dataIndex: 'primary_store_bytes', sorter: (a: IndexInfo,b: IndexInfo) => a.primary_store_bytes-b.primary_store_bytes, render: (v: number) => formatBytes(v) },
  ];
  const columns = allColumns.filter(c => visibleColumns.includes(c.key));
  const currentCluster = clusters.find(c => c.id === clusterId);

  return <Layout className="app-shell">
    <Sider width={244} theme="light" className="app-sider">
      <div className="brand"><div className="brand-mark"><SafetyCertificateOutlined /></div><div><b>ESInspector</b><small>Cluster observability</small></div></div>
      <div className="side-label">WORKSPACE</div>
      <Menu mode="inline" selectedKeys={[active]} onClick={({key}) => setActive(key)} items={[
        {key:'overview', icon:<DashboardOutlined/>, label:'Overview'},
        {key:'indices', icon:<DatabaseOutlined/>, label:'Indices'},
        {key:'nodes', icon:<ClusterOutlined/>, label:'Nodes'},
        {key:'inspection', icon:<ThunderboltOutlined/>, label:'Inspections'},
      ]}/>
      <div className="side-label cluster-label">CONNECTIONS <Button type="text" size="small" icon={<PlusOutlined/>} onClick={() => {form.resetFields();setWizardOpen(true);}} /></div>
      <div className="cluster-list">{clusters.map(c => <div key={c.id} className={`cluster-item ${clusterId===c.id?'selected':''}`} onClick={() => {setClusterId(c.id);setActive('overview')}}><span className="cluster-dot"/><span className="cluster-name">{c.name}</span><span className="cluster-version">{c.version || ''}</span></div>)}{!clusters.length && <Text type="secondary" className="empty-hint">No clusters connected</Text>}</div>
      <div className="sider-bottom"><SettingOutlined/> <span>Settings</span><span className="version">v0.1.0</span></div>
    </Sider>
    <Layout><div className="topbar"><div><Text type="secondary">Workspace</Text><span className="crumb"> / </span><Text strong>{active==='overview'?'Overview':active==='indices'?'Indices':active==='nodes'?'Nodes':'Inspections'}</Text></div><Space><Tag color="green">LOCAL MODE</Tag><Button icon={<ReloadOutlined/>} onClick={() => {refreshClusters(); if(clusterId) {api.overview(clusterId).then(setOverview);api.indices(clusterId).then(setIndices);}}}>Refresh</Button><Button type="primary" icon={<PlusOutlined/>} onClick={() => setWizardOpen(true)}>Add cluster</Button></Space></div>
    <Content className="main-content">
      {!clusters.length ? <div className="welcome"><div className="welcome-icon"><AppstoreOutlined/></div><Title level={2}>Your clusters, understood.</Title><Text type="secondary">Connect an Elasticsearch, OpenSearch, or Easysearch cluster to begin inspecting its health and performance.</Text><Button type="primary" size="large" icon={<PlusOutlined/>} onClick={() => setWizardOpen(true)}>Connect your first cluster</Button></div> : <Spin spinning={loading}>
        <div className="page-heading"><div><Title level={2}>{active==='overview'?'Cluster overview':active==='indices'?'Index explorer':active==='nodes'?'Node explorer':'Cluster inspections'}</Title><Text type="secondary">{currentCluster?.name} <span className="crumb">·</span> {overview?.distribution || currentCluster?.distribution || 'Elasticsearch'} {overview?.version || currentCluster?.version ? ` ${overview?.version || currentCluster?.version}` : ''}</Text></div>{active==='inspection' && <Button type="primary" icon={<ThunderboltOutlined/>} onClick={runInspection}>Run inspection</Button>}</div>
        {active==='overview' && <>
          <Row gutter={[16,16]} className="stat-row">{[
            ['Nodes',overview?.nodes,'Cluster members'],['Indices',overview?.indices,'Open indices'],['Shards',overview?.shards,`${overview?.unassigned_shards || 0} unassigned`],['Documents',formatNumber(overview?.docs || 0),'Across all indices'],
          ].map(([label,value,hint])=><Col xs={24} sm={12} xl={6} key={String(label)}><Card className="stat-card"><Statistic title={String(label)} value={value as any} /><Text type="secondary">{hint}</Text></Card></Col>)}</Row>
          <Row gutter={[16,16]}><Col xs={24} xl={14}><Card title="Cluster health" extra={<Tag color={overview?.status==='green'?'success':overview?.status==='yellow'?'warning':'error'}>{overview?.status || 'unknown'}</Tag>}><Row gutter={16}><Col span={12}><div className="metric-label">JVM heap usage</div><Progress percent={overview?.heap_percent || 0} status={(overview?.heap_percent || 0)>=90?'exception':'normal'} strokeColor={(overview?.heap_percent || 0)>=80?'#d97706':undefined}/></Col><Col span={12}><div className="metric-label">Disk usage</div><Progress percent={overview?.disk_percent || 0} status={(overview?.disk_percent || 0)>=90?'exception':'normal'}/></Col></Row><div className="health-grid"><div><small>Active shards</small><b>{overview?.active_shards ?? '—'}</b></div><div><small>Relocating</small><b>{overview?.relocating_shards ?? '—'}</b></div><div><small>Initializing</small><b>{overview?.initializing_shards ?? '—'}</b></div><div><small>Data nodes</small><b>{overview?.data_nodes ?? '—'}</b></div></div></Card></Col><Col xs={24} xl={10}><Card title="Inspection quick start" className="inspection-card"><div className="quick-icon"><ThunderboltOutlined/></div><Title level={4}>Find the cause, not just the symptom.</Title><Text type="secondary">Run checks for JVM pressure, shard sizing, disk watermarks, cluster allocation and index hygiene.</Text><Button type="primary" block onClick={runInspection}>Run cluster inspection</Button></Card></Col></Row>
          <Card title="Largest indices" className="table-card" extra={<Button type="link" onClick={()=>setActive('indices')}>View all indices →</Button>}><Table rowKey="name" size="middle" pagination={{pageSize:5}} dataSource={[...indices].sort((a,b)=>b.store_bytes-a.store_bytes).slice(0,5)} columns={columns.slice(0,6)} locale={{emptyText:'No index data'}}/></Card>
        </>}
        {active==='indices' && <Card className="table-card" title="Indices" extra={<Space><Input.Search placeholder="Filter indices" allowClear value={search} onChange={e=>setSearch(e.target.value)} style={{width:220}}/><Select mode="multiple" maxTagCount="responsive" value={visibleColumns} onChange={setVisibleColumns} style={{minWidth:210}} options={allColumns.map(c=>({label:c.title,value:c.key}))}/></Space>}><Table rowKey="name" dataSource={filteredIndices} columns={columns} scroll={{x:true}} pagination={{pageSize:20,showSizeChanger:true}}/></Card>}
        {active==='nodes' && <NodePanel clusterId={clusterId!}/>}
        {active==='inspection' && <InspectionPanel clusterId={clusterId!} onRun={runInspection}/>}
      </Spin>}
    </Content></Layout>
    <Modal title="Connect a cluster" open={wizardOpen} onCancel={()=>{setWizardOpen(false);setConnection(undefined);}} onOk={submitWizard} okText="Test & connect" confirmLoading={testing} width={560} destroyOnClose>
      <div className="wizard-intro">Connect securely to an Elasticsearch-compatible cluster. Credentials are stored locally in your SQLite database.</div>
      <Form form={form} layout="vertical" initialValues={{auth_type:'none'}}><Form.Item name="name" label="Connection name" rules={[{required:true}]}><Input placeholder="Production cluster"/></Form.Item><Form.Item name="endpoint" label="Endpoint URL" rules={[{required:true},{type:'url',message:'Enter a valid URL'}]}><Input placeholder="https://es.example.com:9200"/></Form.Item><Form.Item name="auth_type" label="Authentication"><Select options={[{label:'No Authorization',value:'none'},{label:'Basic Auth',value:'basic'},{label:'API Key',value:'api_key'}]}/></Form.Item><Form.Item noStyle shouldUpdate>{({getFieldValue})=>getFieldValue('auth_type')==='basic'?<><Form.Item name="username" label="Username" rules={[{required:true}]}><Input autoComplete="off"/></Form.Item><Form.Item name="password" label="Password" rules={[{required:true}]}><Input.Password autoComplete="new-password"/></Form.Item></>:getFieldValue('auth_type')==='api_key'?<Form.Item name="api_key" label="API Key" rules={[{required:true}]}><Input.Password autoComplete="new-password"/></Form.Item>:null}</Form.Item><Form.Item name="insecure_skip_verify" valuePropName="checked" label="Skip TLS certificate verification"><Switch checkedChildren="Skip" unCheckedChildren="Verify"/></Form.Item></Form>
      {connection && <Alert type="success" showIcon message={`Connected: ${connection.cluster_name}`} description={`${connection.distribution} ${connection.version} · ${connection.status}`}/>}
    </Modal>
  </Layout>;
}

function NodePanel({clusterId}:{clusterId:number}) { const [nodes,setNodes]=useState<any[]>([]); useEffect(()=>{api.nodes(clusterId).then(setNodes).catch((e:any)=>message.error(e.message));},[clusterId]); return <Card title="Cluster nodes"><Table rowKey="id" dataSource={nodes} columns={[{title:'Node',dataIndex:'name'},{title:'Roles',dataIndex:'roles',render:(v:string[])=>v?.join(', ')},{title:'Heap',dataIndex:'heap_percent',render:(v:number)=><Progress percent={v||0} size="small"/>},{title:'CPU',dataIndex:'cpu_percent',render:(v:number)=>`${v||0}%`},{title:'Disk',dataIndex:'disk_percent',render:(v:number)=>`${v||0}%`}]}/></Card>; }
function InspectionPanel({clusterId,onRun}:{clusterId:number;onRun:()=>void}) { const [rows,setRows]=useState<any[]>([]); useEffect(()=>{api.history(clusterId).then(setRows).catch(()=>{});},[clusterId]); return <Card title="Inspection history" extra={<Button type="primary" onClick={onRun}>Run inspection</Button>}><Table rowKey="id" dataSource={rows} columns={[{title:'Started',dataIndex:'created_at'},{title:'Findings',dataIndex:'finding_count'},{title:'Status',dataIndex:'status',render:(v:string)=><Tag color={v==='completed'?'success':'processing'}>{v}</Tag>}]} locale={{emptyText:<Empty description="No inspections yet. Run your first inspection to establish a baseline."/>}}/></Card>; }
function formatBytes(n:number){if(!n)return '0 B';const u=['B','KB','MB','GB','TB'];const i=Math.min(Math.floor(Math.log(n)/Math.log(1024)),4);return `${(n/1024**i).toFixed(1)} ${u[i]}`;}
function formatNumber(n:number){return new Intl.NumberFormat().format(n);}
