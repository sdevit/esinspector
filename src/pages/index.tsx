import React, { useEffect, useMemo, useState } from 'react';
import { Alert, AutoComplete, Button, Card, Col, Collapse, Empty, Form, Input, Layout, Menu, Modal, Progress, Row, Select, Space, Spin, Statistic, Switch, Table, Tag, Tree, Typography, message } from 'antd';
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
  const [form] = Form.useForm();
  const [testing, setTesting] = useState(false);
  const [active, setActive] = useState('overview');
  const [search, setSearch] = useState('');
  const [visibleColumns, setVisibleColumns] = useState(['name', 'health', 'primaries', 'replicas', 'docs', 'field_count', 'store_bytes']);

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
      setWizardOpen(false); form.resetFields();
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
    { key: 'field_count', title: 'Fields', dataIndex: 'field_count', sorter: (a: IndexInfo,b: IndexInfo) => a.field_count-b.field_count, render: (v: number) => v ?? '—' },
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
        {key:'explorer', icon:<ClusterOutlined/>, label:'Cluster Explorer'},
        {key:'shards', icon:<DatabaseOutlined/>, label:'Shard Analyzer'},
        {key:'inspection', icon:<ThunderboltOutlined/>, label:'Inspections'},
        {key:'devtools', icon:<SettingOutlined/>, label:'DevTools'},
      ]}/>
      <div className="side-label cluster-label">CONNECTIONS <Button type="text" size="small" icon={<PlusOutlined/>} onClick={() => {form.resetFields();setWizardOpen(true);}} /></div>
      <div className="cluster-list">{clusters.map(c => <div key={c.id} className={`cluster-item ${clusterId===c.id?'selected':''}`} onClick={() => {setClusterId(c.id);setActive('overview')}}><span className="cluster-dot"/><span className="cluster-name">{c.name}</span><span className="cluster-version">{c.version || ''}</span></div>)}{!clusters.length && <Text type="secondary" className="empty-hint">No clusters connected</Text>}</div>
      <div className="sider-bottom"><SettingOutlined/> <span>Settings</span><span className="version">v0.1.0</span></div>
    </Sider>
    <Layout><div className="topbar"><div><Text type="secondary">Workspace</Text><span className="crumb"> / </span><Text strong>{active==='overview'?'Overview':active==='indices'?'Indices':active==='explorer'?'Cluster Explorer':active==='shards'?'Shard Analyzer':active==='inspection'?'Inspections':'DevTools'}</Text></div><Space><Tag color="green">LOCAL MODE</Tag><Button icon={<ReloadOutlined/>} onClick={() => {refreshClusters(); if(clusterId) {api.overview(clusterId).then(setOverview);api.indices(clusterId).then(setIndices);}}}>Refresh</Button><Button type="primary" icon={<PlusOutlined/>} onClick={() => setWizardOpen(true)}>Add cluster</Button></Space></div>
    <Content className="main-content">
      {!clusters.length ? <div className="welcome"><div className="welcome-icon"><AppstoreOutlined/></div><Title level={2}>Your clusters, understood.</Title><Text type="secondary">Connect an Elasticsearch, OpenSearch, or Easysearch cluster to begin inspecting its health and performance.</Text><Button type="primary" size="large" icon={<PlusOutlined/>} onClick={() => setWizardOpen(true)}>Connect your first cluster</Button></div> : <Spin spinning={loading}>
        <div className="page-heading"><div><Title level={2}>{active==='overview'?'Cluster overview':active==='indices'?'Index explorer':active==='explorer'?'Cluster Explorer':active==='shards'?'Shard Analyzer':active==='inspection'?'Cluster inspections':'Guided DevTools'}</Title><Text type="secondary">{currentCluster?.name} <span className="crumb">·</span> {overview?.distribution || currentCluster?.distribution || 'Elasticsearch'} {overview?.version || currentCluster?.version ? ` ${overview?.version || currentCluster?.version}` : ''}</Text></div>{active==='inspection' && <Button type="primary" icon={<ThunderboltOutlined/>} onClick={runInspection}>Run inspection</Button>}</div>
        {active==='overview' && <>
          <Row gutter={[16,16]} className="stat-row">{[
            ['Nodes',overview?.nodes,'Cluster members'],['Indices',overview?.indices,'Open indices'],['Shards',overview?.shards,`${overview?.unassigned_shards || 0} unassigned`],['Documents',formatNumber(overview?.docs || 0),'Across all indices'],
          ].map(([label,value,hint])=><Col xs={24} sm={12} xl={6} key={String(label)}><Card className="stat-card"><Statistic title={String(label)} value={value as any} /><Text type="secondary">{hint}</Text></Card></Col>)}</Row>
          <Row gutter={[16,16]}><Col xs={24} xl={14}><Card title="Cluster health" extra={<Tag color={overview?.status==='green'?'success':overview?.status==='yellow'?'warning':'error'}>{overview?.status || 'unknown'}</Tag>}><Row gutter={16}><Col span={12}><div className="metric-label">JVM heap usage</div><Progress percent={overview?.heap_percent || 0} status={(overview?.heap_percent || 0)>=90?'exception':'normal'} strokeColor={(overview?.heap_percent || 0)>=80?'#d97706':undefined}/></Col><Col span={12}><div className="metric-label">Disk usage</div><Progress percent={overview?.disk_percent || 0} status={(overview?.disk_percent || 0)>=90?'exception':'normal'}/></Col></Row><div className="health-grid"><div><small>Active shards</small><b>{overview?.active_shards ?? '—'}</b></div><div><small>Relocating</small><b>{overview?.relocating_shards ?? '—'}</b></div><div><small>Initializing</small><b>{overview?.initializing_shards ?? '—'}</b></div><div><small>Data nodes</small><b>{overview?.data_nodes ?? '—'}</b></div></div></Card></Col><Col xs={24} xl={10}><Card title="Inspection quick start" className="inspection-card"><div className="quick-icon"><ThunderboltOutlined/></div><Title level={4}>Find the cause, not just the symptom.</Title><Text type="secondary">Run checks for JVM pressure, shard sizing, disk watermarks, cluster allocation and index hygiene.</Text><Button type="primary" block onClick={runInspection}>Run cluster inspection</Button></Card></Col></Row>
          <Card title="Largest indices" className="table-card" extra={<Button type="link" onClick={()=>setActive('indices')}>View all indices →</Button>}><Table rowKey="name" size="middle" pagination={{pageSize:5}} dataSource={[...indices].sort((a,b)=>b.store_bytes-a.store_bytes).slice(0,5)} columns={columns.slice(0,6)} locale={{emptyText:'No index data'}}/></Card>
        </>}
        {active==='indices' && <Card className="table-card" title="Indices" extra={<Space><Input.Search placeholder="Filter indices" allowClear value={search} onChange={e=>setSearch(e.target.value)} style={{width:220}}/><Select mode="multiple" maxTagCount="responsive" value={visibleColumns} onChange={setVisibleColumns} style={{minWidth:210}} options={allColumns.map(c=>({label:c.title,value:c.key}))}/></Space>}><Table rowKey="name" dataSource={filteredIndices} columns={columns} scroll={{x:true}} pagination={{pageSize:20,showSizeChanger:true}} expandable={{expandedRowRender:(record:IndexInfo)=><IndexDetailPanel clusterId={clusterId!} name={record.name}/>}}/></Card>}
        {active==='explorer' && <ExplorerPanel clusterId={clusterId!} mode="cluster"/>}
        {active==='shards' && <ExplorerPanel clusterId={clusterId!} mode="shards"/>}
        {active==='inspection' && <InspectionPanel clusterId={clusterId!} onRun={runInspection}/>}
        {active==='devtools' && <DevToolsPanel clusterId={clusterId!}/>}
      </Spin>}
    </Content></Layout>
    <Modal title="Connect a cluster" open={wizardOpen} onCancel={()=>{setWizardOpen(false);}} onOk={submitWizard} okText="Test & connect" confirmLoading={testing} width={560} destroyOnClose>
      <div className="wizard-intro">Connect to an Elasticsearch-compatible cluster. Credentials are stored locally in your SQLite database.</div>
      <Form form={form} layout="vertical" initialValues={{auth_type:'none'}}><Form.Item name="name" label="Connection name" rules={[{required:true}]}><Input placeholder="Production cluster"/></Form.Item><Form.Item name="endpoint" label="Endpoint URL" rules={[{required:true},{type:'url',message:'Enter a valid URL'}]}><Input placeholder="https://es.example.com:9200"/></Form.Item><Form.Item name="auth_type" label="Authentication"><Select options={[{label:'No Authorization',value:'none'},{label:'Basic Auth',value:'basic'},{label:'API Key',value:'api_key'}]}/></Form.Item><Form.Item noStyle shouldUpdate>{({getFieldValue})=>getFieldValue('auth_type')==='basic'?<><Form.Item name="username" label="Username" rules={[{required:true}]}><Input autoComplete="off"/></Form.Item><Form.Item name="password" label="Password" rules={[{required:true}]}><Input.Password autoComplete="new-password"/></Form.Item></>:getFieldValue('auth_type')==='api_key'?<Form.Item name="api_key" label="API Key" rules={[{required:true}]}><Input.Password autoComplete="new-password"/></Form.Item>:null}</Form.Item><Form.Item name="insecure_skip_verify" valuePropName="checked" label="Skip TLS certificate verification"><Switch checkedChildren="Skip" unCheckedChildren="Verify"/></Form.Item></Form>
    </Modal>
  </Layout>;
}


function IndexDetailPanel({clusterId,name}:{clusterId:number;name:string}) {
 const [detail,setDetail]=useState<any>(); const [busy,setBusy]=useState(false);
 useEffect(()=>{let alive=true;setBusy(true);api.indexDetail(clusterId,name).then(v=>{if(alive)setDetail(v)}).catch((e:any)=>message.error(`Unable to load ${name}: ${e.message}`)).finally(()=>{if(alive)setBusy(false)});return()=>{alive=false}},[clusterId,name]);
 const treeData=(nodes:any[]):any[]=>nodes.map(n=>({title:<Space size={6}><Text strong>{n.name}</Text><Text type="secondary">{n.type}</Text><Text code type="secondary">{n.path}</Text></Space>,key:n.path,children:n.children?.length?treeData(n.children):undefined}));
 const stats=detail?.stats||{}; const prim=stats.primaries||{}; const docs=prim.docs||{}; const store=prim.store||{}; const indexing=prim.indexing||{}; const search=prim.search||{}; const segments=prim.segments||{};
 const typeRows=Object.entries(detail?.field_types||{}).map(([type,count])=>({type,count}));
 return <div className="index-detail">{busy?<Spin/>:detail?<>
  <Row gutter={[12,12]} className="index-detail-stats">{[['Fields',detail.field_count],['Documents',docs.count??'—'],['Deleted docs',docs.deleted??'—'],['Primary store',formatBytes(store.size_in_bytes||0)],['Segments',segments.count??'—'],['Indexing ops',indexing.index_total??'—'],['Search queries',search.query_total??'—']].map(([label,value])=><Col xs={12} sm={8} lg={3} key={String(label)}><Card size="small"><Statistic title={String(label)} value={value as any}/></Card></Col>)}</Row>
  <Collapse defaultActiveKey={['fields']} items={[
   {key:'fields',label:`Field mapping · ${detail.field_count} fields`,children:<Row gutter={16}><Col xs={24} lg={16}><Tree showLine defaultExpandAll treeData={treeData(detail.fields||[])}/></Col><Col xs={24} lg={8}><Typography.Title level={5}>Field types</Typography.Title><Table size="small" rowKey="type" pagination={false} dataSource={typeRows} columns={[{title:'Type',dataIndex:'type'},{title:'Count',dataIndex:'count',align:'right'}]}/></Col></Row>},
   {key:'settings',label:'Index settings',children:<pre className="index-json">{JSON.stringify(detail.settings,null,2)}</pre>},
   {key:'aliases',label:`Aliases · ${Object.keys(detail.aliases||{}).length}`,children:Object.keys(detail.aliases||{}).length?<Table size="small" pagination={false} rowKey="name" dataSource={Object.entries(detail.aliases).map(([name,value])=>({name,definition:value}))} columns={[{title:'Alias',dataIndex:'name'},{title:'Definition',dataIndex:'definition',render:(v:any)=><pre className="index-json">{JSON.stringify(v,null,2)}</pre>}]} />:<Empty description="No aliases"/>},
   {key:'stats',label:'Index statistics',children:<pre className="index-json">{JSON.stringify(stats,null,2)}</pre>},
   {key:'mapping',label:'Raw mapping JSON',children:<pre className="index-json">{JSON.stringify(detail.mapping,null,2)}</pre>}
  ]}/>
 </>:<Empty description="No index detail"/>}</div>;
}

function ExplorerPanel({clusterId,mode}:{clusterId:number;mode:'cluster'|'shards'}) {
 const [data,setData]=useState<any>(); const [busy,setBusy]=useState(false); const [filter,setFilter]=useState('all'); const [query,setQuery]=useState('');
 const load=()=>{setBusy(true);api.explorer(clusterId).then(setData).catch((e:any)=>message.error(`Explorer query failed: ${e.message}`)).finally(()=>setBusy(false));};
 useEffect(()=>{setData(undefined);load();},[clusterId]);
 const shards=data?.shards||[]; const nodes=data?.nodes||[]; const recoveries=data?.recoveries||[];
 const unassigned=shards.filter((s:any)=>s.state==='UNASSIGNED'); const relocating=shards.filter((s:any)=>s.state==='RELOCATING'); const initializing=shards.filter((s:any)=>s.state==='INITIALIZING');
 const distribution=Object.entries(shards.reduce((a:any,s:any)=>{if(s.node)a[s.node]=(a[s.node]||0)+1;return a;},{})).map(([node,count])=>({node,count}));
 const visibleShards=shards.filter((s:any)=>(filter==='all'||s.state===filter)&&(`${s.index} ${s.node} ${s.state} ${s.unassigned_reason}`.toLowerCase().includes(query.toLowerCase())));
 return <div className="explorer-page"><div className="explorer-toolbar"><Space><Tag color="blue">{nodes.length} nodes</Tag><Tag>{shards.length} shard copies</Tag><Tag color={unassigned.length?'error':'success'}>{unassigned.length} unassigned</Tag></Space><Button icon={<ReloadOutlined/>} loading={busy} onClick={load}>Refresh topology</Button></div>
 {mode==='cluster'?<>
  <Row gutter={[12,12]} className="stat-row">{[['Nodes',nodes.length],['Shard copies',shards.length],['Unassigned',unassigned.length],['Recovering',initializing.length+relocating.length]].map(([label,value])=><Col xs={12} lg={6} key={String(label)}><Card size="small"><Statistic title={String(label)} value={value as number}/></Card></Col>)}</Row>
  <Card title="Node topology" extra={<Text type="secondary">Roles and resource pressure</Text>}><Table size="middle" rowKey="id" dataSource={nodes} pagination={false} columns={[{title:'Node',dataIndex:'name',render:(v:string,r:any)=><Space direction="vertical" size={0}><Text strong>{v}</Text><Text type="secondary" code>{r.id}</Text></Space>},{title:'Roles',dataIndex:'roles',render:(v:string[])=>v?.length?v.map(x=><Tag key={x}>{x}</Tag>):<Tag>legacy / unknown</Tag>},{title:'Heap',dataIndex:'heap_percent',render:(v:number)=><Progress percent={Math.round(v||0)} size="small" status={(v||0)>=90?'exception':'normal'}/>},{title:'CPU',dataIndex:'cpu_percent',render:(v:number)=>`${v||0}%`},{title:'Disk',dataIndex:'disk_percent',render:(v:number)=><Progress percent={Math.round(v||0)} size="small" status={(v||0)>=90?'exception':'normal'}/>},{title:'Shard copies',render:(_:any,r:any)=>shards.filter((x:any)=>x.node===r.name).length}]}/></Card>
  <Row gutter={[12,12]}><Col xs={24} xl={14}><Card title="Shard placement by node"><Table size="small" rowKey="node" pagination={false} dataSource={distribution.sort((a:any,b:any)=>Number(b.count)-Number(a.count))} columns={[{title:'Node',dataIndex:'node'},{title:'Shard copies',dataIndex:'count',sorter:(a:any,b:any)=>a.count-b.count,render:(v:number)=><Text strong>{v}</Text>}]}/></Card></Col><Col xs={24} xl={10}><Card title="Cluster settings"><pre className="index-json">{JSON.stringify(data?.cluster_settings||{},null,2)}</pre></Card></Col></Row>
 </>:<>
  <Row gutter={[12,12]} className="stat-row">{[['Total copies',shards.length],['Unassigned',unassigned.length],['Relocating',relocating.length],['Initializing',initializing.length]].map(([label,value])=><Col xs={12} lg={6} key={String(label)}><Card size="small"><Statistic title={String(label)} value={value as number}/></Card></Col>)}</Row>
  {!!unassigned.length&&<Alert type="error" showIcon message={`${unassigned.length} shard copies are unassigned`} description="Inspect the recorded unassigned reason. Allocation explanations can be requested for individual shards through DevTools using POST /_cluster/allocation/explain." style={{marginBottom:16}}/>}
  <Card title="Shard analyzer" extra={<Space><Input.Search placeholder="Filter index, node or reason" allowClear value={query} onChange={e=>setQuery(e.target.value)} style={{width:230}}/><Select value={filter} onChange={setFilter} style={{width:160}} options={[{label:'All states',value:'all'},{label:'UNASSIGNED',value:'UNASSIGNED'},{label:'STARTED',value:'STARTED'},{label:'RELOCATING',value:'RELOCATING'},{label:'INITIALIZING',value:'INITIALIZING'}]}/></Space>}><Table size="middle" rowKey={(r:any)=>`${r.index}-${r.shard}-${r.primary}`} dataSource={visibleShards} scroll={{x:true}} pagination={{pageSize:20,showSizeChanger:true}} columns={[{title:'Index',dataIndex:'index',render:(v:string)=><Text strong>{v}</Text>,sorter:(a:any,b:any)=>a.index.localeCompare(b.index)},{title:'Shard',dataIndex:'shard',width:80},{title:'Copy',dataIndex:'primary',width:90,render:(v:string)=><Tag color={v==='p'?'blue':'default'}>{v==='p'?'Primary':'Replica'}</Tag>},{title:'State',dataIndex:'state',render:(v:string)=><Tag color={v==='STARTED'?'success':v==='UNASSIGNED'?'error':'warning'}>{v}</Tag>},{title:'Node',dataIndex:'node',render:(v:string)=>v||'—'},{title:'IP',dataIndex:'ip'},{title:'Docs',dataIndex:'docs',align:'right' as const},{title:'Store',dataIndex:'store',align:'right' as const},{title:'Unassigned reason',dataIndex:'unassigned_reason',render:(v:string)=>v||'—'}]}/></Card>
  <Card title={`Active recoveries · ${recoveries.length}`} style={{marginTop:16}}><Table size="small" rowKey={(r:any)=>`${r.index}-${r.shard}`} dataSource={recoveries} pagination={false} locale={{emptyText:'No active shard recoveries'}} columns={[{title:'Index',dataIndex:'index'},{title:'Shard',dataIndex:'shard'},{title:'Stage',dataIndex:'stage',render:(v:string)=><Tag color="processing">{v}</Tag>},{title:'Type',dataIndex:'type'},{title:'Source',dataIndex:'source_node'},{title:'Target',dataIndex:'target_node'},{title:'Files',dataIndex:'files_percent'},{title:'Bytes',dataIndex:'bytes_percent'},{title:'Translog',dataIndex:'translog_percent'}]}/></Card>
 </>}
 </div>;
}
function InspectionPanel({clusterId,onRun}:{clusterId:number;onRun:()=>Promise<void>}) {
 const [rows,setRows]=useState<any[]>([]); const [severity,setSeverity]=useState('all'); const [busy,setBusy]=useState(false);
 const refresh=()=>api.history(clusterId).then(setRows).catch((e:any)=>message.error(e.message));
 useEffect(()=>{refresh();},[clusterId]);
 const run=async()=>{setBusy(true);try{await onRun();await refresh();}finally{setBusy(false);}};
 const expanded=(record:any)=>{let findings:any[]=[];try{findings=JSON.parse(record.findings||'[]')}catch{};const visible=findings.filter(f=>severity==='all'||f.severity===severity);return <div className="finding-list">{visible.length?visible.map((f:any,i:number)=><Alert key={`${f.code}-${i}`} style={{marginBottom:8}} type={f.severity==='critical'?'error':f.severity==='warning'?'warning':'info'} showIcon message={<Space><Tag color={f.severity==='critical'?'red':f.severity==='warning'?'orange':'blue'}>{f.severity.toUpperCase()}</Tag><b>{f.title}</b><Text type="secondary">{f.code}</Text></Space>} description={<><div>{f.detail}</div><div style={{marginTop:6}}><b>建议：</b>{f.recommendation}</div>{f.evidence!==undefined&&<pre className="finding-evidence">{JSON.stringify(f.evidence,null,2)}</pre>}</>}/> ):<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No findings in this filter"/>}</div>;};
 return <Card title="Inspection runs" extra={<Space><Select value={severity} onChange={setSeverity} style={{width:130}} options={[{label:'All severities',value:'all'},{label:'Critical',value:'critical'},{label:'Warning',value:'warning'},{label:'Info',value:'info'}]}/><Button icon={<ReloadOutlined/>} onClick={refresh}>Refresh</Button><Button type="primary" loading={busy} onClick={run}>Run full inspection</Button></Space>}><Alert type="info" showIcon style={{marginBottom:16}} message="Baseline inspection" description="Checks cluster health, JVM pressure, unassigned shards, shard density, replica safety, primary shard sizing and deleted-document ratios. Expand a run to review evidence and remediation guidance."/><Table rowKey="id" dataSource={rows} expandable={{expandedRowRender:expanded}} columns={[{title:'Started',dataIndex:'created_at',render:(v:string)=>new Date(v).toLocaleString()},{title:'Findings',dataIndex:'finding_count',sorter:(a:any,b:any)=>a.finding_count-b.finding_count,render:(v:number)=><Tag color={v?'warning':'success'}>{v}</Tag>},{title:'Status',dataIndex:'status',render:(v:string)=><Tag color={v==='completed'?'success':'processing'}>{v}</Tag>}]} locale={{emptyText:<Empty description="No inspections yet. Run a full inspection to establish a baseline."/>}}/></Card>;
}
const DEVTOOLS_SNIPPETS = [
 {label:'Cluster health',method:'GET',path:'/_cluster/health',body:'',hint:'查看集群健康状态、节点数和分片分配情况。'},
 {label:'Node stats',method:'GET',path:'/_nodes/stats/jvm,os,process,fs',body:'',hint:'查看 JVM、CPU、进程和磁盘指标。'},
 {label:'Hot threads',method:'GET',path:'/_nodes/hot_threads?threads=10&interval=500ms',body:'',hint:'采集热点线程，定位 CPU 或线程执行热点。'},
 {label:'Shard allocation',method:'GET',path:'/_cat/shards?v=true&bytes=gb',body:'',hint:'查看分片分布、状态和所在节点。'},
 {label:'Largest indices',method:'GET',path:'/_cat/indices?v=true&bytes=gb&s=store.size:desc',body:'',hint:'按存储空间查看最大的索引。'},
 {label:'Search',method:'POST',path:'/logs-*/_search',body:JSON.stringify({size:10,query:{match_all:{}}},null,2),hint:'只读搜索示例。将 logs-* 替换成实际索引或别名。'},
 {label:'Slow queries',method:'POST',path:'/logs-*/_search',body:JSON.stringify({size:0,aggs:{slow_terms:{terms:{field:'service.name.keyword',size:10}}}},null,2),hint:'聚合分析示例，请按实际 mapping 调整字段。'},
 {label:'Field capabilities',method:'GET',path:'/logs-*/_field_caps?fields=*&include_unmapped=true',body:'',hint:'查看跨索引字段类型兼容情况。'},
 {label:'Index segments',method:'GET',path:'/_cat/segments?v=true&bytes=gb',body:'',hint:'观察 segment 数量和大小，辅助分析小 segment 问题。'},
];
function describeDevtoolsPath(path:string,method:string) {
 const p=path.toLowerCase();
 if(p.includes('_cluster/health')) return '集群健康检查：查看 green / yellow / red 状态、节点数量及未分配分片。';
 if(p.includes('_cluster/allocation/explain')) return '分片分配诊断：解释指定分片为何无法分配，可配合 POST 请求提交 shard、index 和 primary 参数。';
 if(p.includes('_nodes/hot_threads')) return '热点线程采样：定位 CPU 密集型线程、长时间运行的线程和线程栈热点。';
 if(p.includes('_nodes/stats')) return '节点运行指标：查看 JVM、GC、CPU、文件系统、线程池等资源指标。';
 if(p.includes('_cat/shards')) return '分片清单：重点观察 UNASSIGNED、INITIALIZING、RELOCATING 状态，以及分片在节点间的分布。';
 if(p.includes('_cat/indices')) return '索引清单：结合 docs.deleted、store.size、pri.store.size 识别索引膨胀和碎片整理候选。';
 if(p.endsWith('_search')) return '只读搜索：支持 query、aggs、sort、track_total_hits、profile 等 Search API 参数。';
 if(p.endsWith('_count')) return '文档计数：只返回匹配文档数量，适合验证过滤条件和查询范围。';
 if(p.includes('_field_caps')) return '字段能力检查：排查跨索引同名字段类型冲突，特别适用于 data stream 和索引别名。';
 if(p.includes('_analyze')) return '分词分析：使用指定 analyzer / tokenizer 检查文本分词结果。';
 if(p.includes('_segments')) return 'Segment 检查：观察 segment 数量、大小和内存占用，辅助判断小 segment 与 merge 压力。';
 return method==='POST'?'POST 仅开放白名单中的只读查询与分析 API。请求 Body 必须是合法 JSON。':'GET 请求用于读取集群状态、节点、索引和分片信息。可输入 API 路径或选择下方示例。';
}
function DevToolsPanel({clusterId}:{clusterId:number}) {
 const [method,setMethod]=useState('GET'); const [path,setPath]=useState('/_cluster/health'); const [body,setBody]=useState('');
 const [result,setResult]=useState<any>(); const [busy,setBusy]=useState(false); const [history,setHistory]=useState<any[]>([]); const [audit,setAudit]=useState<any[]>([]); const [operationMode,setOperationMode]=useState(false); const [modeExpiry,setModeExpiry]=useState(''); const [hint,setHint]=useState('选择一个 API 示例，或输入 API 路径。');
 const loadHistory=()=>api.devtoolsHistory(clusterId).then(setHistory).catch((e:any)=>message.error(e.message)); const loadAudit=()=>api.operationAudit(clusterId).then(setAudit).catch((e:any)=>message.error(e.message)); const loadMode=()=>api.operationMode(clusterId).then(v=>{setOperationMode(v.enabled);setModeExpiry(v.expires_at)}).catch(()=>{});
 useEffect(()=>{setResult(undefined);loadHistory();loadAudit();loadMode();},[clusterId]);
 const suggestions=DEVTOOLS_SNIPPETS.filter(x=>x.path.toLowerCase().includes(path.toLowerCase())||x.label.toLowerCase().includes(path.toLowerCase())).map(x=>({value:x.path,label:<div style={{display:'flex',justifyContent:'space-between',gap:12}}><span>{x.path}</span><Text type="secondary">{x.label}</Text></div>}));
 const choose=(v:string)=>{const s=DEVTOOLS_SNIPPETS.find(x=>x.path===v);if(s){setMethod(s.method);setPath(s.path);setBody(s.body);setHint(s.hint);}};
 const mutation=()=>method!=='GET' && !(method==='POST' && ['/_search','/_count','/_msearch','/_field_caps','/_validate/query','/_analyze','/_terms_enum','/_rank_eval','/_search_shards','/_cluster/allocation/explain'].some(x=>path.toLowerCase().endsWith(x)));
 const execute=async(confirmed=false)=>{if(!path.trim())return;setBusy(true);setResult(undefined);try{const r=await api.devtools(clusterId,{method,path,body,confirmed});let parsed:any;try{parsed=JSON.parse(r.body)}catch{parsed=r.body};setResult({...r,parsed});loadHistory();if(mutation())loadAudit();}catch(e:any){setResult({error:e.message});loadHistory();if(mutation())loadAudit();}finally{setBusy(false);}};
 const run=()=>{if(mutation()){if(!operationMode){Modal.warning({title:'Operation mode is disabled',content:'Enable operation mode first. This request can change cluster data or settings.'});return;}Modal.confirm({title:'Confirm cluster operation',width:620,okText:'I understand, execute',okButtonProps:{danger:true},cancelText:'Cancel',content:<div><Alert type="warning" showIcon message="This request may modify or delete cluster data." description="The request, body, result, timestamp and confirmation will be written to the SQLite audit log."/><p><b>{method} {path}</b></p><pre className="operation-preview">{body||'(empty request body)'}</pre><p>Only proceed if you have reviewed the target cluster and request.</p></div>,onOk:()=>execute(true)});return;}execute(false);};
 const enableMode=()=>Modal.confirm({title:'Enable operation mode?',okText:'Enable for 15 minutes',okButtonProps:{danger:true},cancelText:'Cancel',content:<Alert type="warning" showIcon message="You are enabling write access in DevTools." description="Mutating requests will require a separate confirmation each time. All attempts and results will be recorded in the audit log. The mode automatically expires after 15 minutes and can be disabled at any time."/>,onOk:async()=>{await api.enableOperationMode(clusterId);loadMode();message.warning('Operation mode enabled for 15 minutes');}});
 const disableMode=async()=>{await api.disableOperationMode(clusterId);setOperationMode(false);message.success('Operation mode disabled');};
 const restore=(r:any)=>{setMethod(r.method);setPath(r.path);setBody(r.body);setHint('已从历史记录恢复请求。');};
 return <div className="devtools-layout">
  <Card className="devtools-editor" title={<Space><span>Console</span><Tag color={operationMode?'red':'blue'}>{operationMode?'Operation mode':'Guided mode'}</Tag></Space>} extra={<Space>{operationMode?<><Tag color="red">Expires {new Date(modeExpiry).toLocaleTimeString()}</Tag><Button danger size="small" onClick={disableMode}>Disable operations</Button></>:<Button danger size="small" onClick={enableMode}>Enable operation mode</Button>}</Space>}>
   <div className="devtools-toolbar"><Select value={method} onChange={v=>{setMethod(v);setHint(describeDevtoolsPath(path,v));}} options={[{value:'GET',label:'GET'},{value:'POST',label:'POST'},{value:'PUT',label:'PUT'},{value:'PATCH',label:'PATCH'},{value:'DELETE',label:'DELETE'}]} style={{width:100}}/><AutoComplete value={path} onChange={v=>{setPath(v);setHint(describeDevtoolsPath(v,method));}} onSelect={choose} options={suggestions} style={{flex:1}}><Input placeholder="/_cluster/health" onPressEnter={run}/></AutoComplete><Button type={mutation()?'primary':'primary'} danger={mutation()} onClick={run} loading={busy}>Run</Button></div>
   <div className="devtools-hint"><SafetyCertificateOutlined/><span>{hint}</span></div>
   {method==='POST' && <div className="devtools-body-label">Request body <Text type="secondary">JSON</Text></div>}
   {method==='POST' && <Input.TextArea className="devtools-code" value={body} onChange={e=>setBody(e.target.value)} spellCheck={false} autoSize={{minRows:10,maxRows:24}} placeholder={'{\n  "query": { "match_all": {} }\n}'}/>}
   <div className="devtools-examples"><Text type="secondary">Examples</Text>{DEVTOOLS_SNIPPETS.map(s=><Button key={s.label} size="small" type="text" onClick={()=>choose(s.path)}>{s.label}</Button>)}</div>
   <Alert showIcon type="info" message="Guided safety policy" description="GET and allowlisted read-only POST requests run directly. Other methods and mutating POST APIs require operation mode plus a separate confirmation for every request. Every operation attempt is recorded in the audit log."/>
  </Card>
  <Card className="devtools-result" title="Response" extra={result?.status?<Space><Tag color={result.status>=200&&result.status<300?'success':'error'}>{result.status}</Tag><Text type="secondary">{result.duration_ms} ms</Text></Space>:null}>
   {busy?<div className="devtools-empty"><Spin tip="Running request…"/></div>:result?<><div className="response-actions"><Button size="small" onClick={()=>{const v=typeof result.parsed==='string'?result.parsed:JSON.stringify(result.parsed,null,2);navigator.clipboard?.writeText(v);message.success('Response copied')}}>Copy response</Button></div><pre className="devtools-response">{result.error || (typeof result.parsed==='string'?result.parsed:JSON.stringify(result.parsed,null,2))}</pre></>:<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Run a request to inspect the response"/>}
  </Card>
  <Card className="devtools-history" title="Recent requests" extra={<Text type="secondary">Saved in SQLite · last 100</Text>}>
   <Table size="small" rowKey="id" dataSource={history} pagination={{pageSize:6}} locale={{emptyText:'No request history yet'}} columns={[{title:'Method',dataIndex:'method',width:85,render:(v:string)=><Tag color={v==='GET'?'blue':'purple'}>{v}</Tag>},{title:'API path',dataIndex:'path',render:(v:string)=><Text code>{v}</Text>},{title:'Status',dataIndex:'status_code',width:85,render:(v:number)=>v?<Tag color={v>=200&&v<300?'success':'error'}>{v}</Tag>:'—'},{title:'Time',dataIndex:'duration_ms',width:80,render:(v:number)=>`${v} ms`},{title:'',width:90,render:(_:any,r:any)=><Button size="small" type="link" onClick={()=>restore(r)}>Load</Button>}]} />
  </Card>
  <Card className="devtools-history" title="Operation audit log" extra={<Text type="secondary">SQLite · last 200 operations</Text>}>
   <Table size="small" rowKey="id" dataSource={audit} pagination={{pageSize:6}} locale={{emptyText:'No operation attempts recorded'}} columns={[{title:'Time',dataIndex:'created_at',render:(v:string)=>new Date(v).toLocaleString()},{title:'Request',render:(_:any,r:any)=><Text code>{r.method} {r.path}</Text>},{title:'Status',dataIndex:'status_code',render:(v:number)=>v||'—'},{title:'Outcome',dataIndex:'outcome',render:(v:string)=><Tag color={v==='success'?'success':v==='blocked'?'error':'warning'}>{v}</Tag>},{title:'Confirmed',dataIndex:'confirmed',render:(v:boolean)=>v?'Yes':'No'},{title:'Details',dataIndex:'error',render:(v:string)=>v||'—'}]}/>
  </Card>
 </div>;
}

function formatBytes(n:number){if(!n)return '0 B';const u=['B','KB','MB','GB','TB'];const i=Math.min(Math.floor(Math.log(n)/Math.log(1024)),4);return `${(n/1024**i).toFixed(1)} ${u[i]}`;}
function formatNumber(n:number){return new Intl.NumberFormat().format(n);}
