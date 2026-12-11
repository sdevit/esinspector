import React, { useEffect, useState } from 'react';
import { Alert, AutoComplete, Button, Card, Empty, Input, Modal, Progress, Select, Space, Spin, Table, Tag, Typography, message } from 'antd';
import { SafetyCertificateOutlined } from '@ant-design/icons';
const { Text } = Typography;
import { devtoolsService } from '../services/devtools';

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
export function DevToolsPanel({clusterId}:{clusterId:number}) {
 const [method,setMethod]=useState('GET'); const [path,setPath]=useState('/_cluster/health'); const [body,setBody]=useState('');
 const [result,setResult]=useState<any>(); const [busy,setBusy]=useState(false); const [history,setHistory]=useState<any[]>([]); const [audit,setAudit]=useState<any[]>([]); const [operationMode,setOperationMode]=useState(false); const [modeExpiry,setModeExpiry]=useState(''); const [hint,setHint]=useState('选择一个 API 示例，或输入 API 路径。');
 const loadHistory=()=>devtoolsService.history(clusterId).then(setHistory).catch((e:any)=>message.error(e.message)); const loadAudit=()=>devtoolsService.audit(clusterId).then(setAudit).catch((e:any)=>message.error(e.message)); const loadMode=()=>devtoolsService.mode(clusterId).then(v=>{setOperationMode(v.enabled);setModeExpiry(v.expires_at)}).catch(()=>{});
 useEffect(()=>{setResult(undefined);loadHistory();loadAudit();loadMode();},[clusterId]);
 const suggestions=DEVTOOLS_SNIPPETS.filter(x=>x.path.toLowerCase().includes(path.toLowerCase())||x.label.toLowerCase().includes(path.toLowerCase())).map(x=>({value:x.path,label:<div style={{display:'flex',justifyContent:'space-between',gap:12}}><span>{x.path}</span><Text type="secondary">{x.label}</Text></div>}));
 const choose=(v:string)=>{const s=DEVTOOLS_SNIPPETS.find(x=>x.path===v);if(s){setMethod(s.method);setPath(s.path);setBody(s.body);setHint(s.hint);}};
 const mutation=()=>method!=='GET' && !(method==='POST' && ['/_search','/_count','/_msearch','/_field_caps','/_validate/query','/_analyze','/_terms_enum','/_rank_eval','/_search_shards','/_cluster/allocation/explain'].some(x=>path.toLowerCase().endsWith(x)));
 const execute=async(confirmed=false)=>{if(!path.trim())return;setBusy(true);setResult(undefined);try{const r=await devtoolsService.execute(clusterId,{method,path,body,confirmed});let parsed:any;try{parsed=JSON.parse(r.body)}catch{parsed=r.body};setResult({...r,parsed});loadHistory();if(mutation())loadAudit();}catch(e:any){setResult({error:e.message});loadHistory();if(mutation())loadAudit();}finally{setBusy(false);}};
 const run=()=>{if(mutation()){if(!operationMode){Modal.warning({title:'Operation mode is disabled',content:'Enable operation mode first. This request can change cluster data or settings.'});return;}Modal.confirm({title:'Confirm cluster operation',width:620,okText:'I understand, execute',okButtonProps:{danger:true},cancelText:'Cancel',content:<div><Alert type="warning" showIcon message="This request may modify or delete cluster data." description="The request, body, result, timestamp and confirmation will be written to the SQLite audit log."/><p><b>{method} {path}</b></p><pre className="operation-preview">{body||'(empty request body)'}</pre><p>Only proceed if you have reviewed the target cluster and request.</p></div>,onOk:()=>execute(true)});return;}execute(false);};
 const enableMode=()=>Modal.confirm({title:'Enable operation mode?',okText:'Enable for 15 minutes',okButtonProps:{danger:true},cancelText:'Cancel',content:<Alert type="warning" showIcon message="You are enabling write access in DevTools." description="Mutating requests will require a separate confirmation each time. All attempts and results will be recorded in the audit log. The mode automatically expires after 15 minutes and can be disabled at any time."/>,onOk:async()=>{await devtoolsService.enableMode(clusterId);loadMode();message.warning('Operation mode enabled for 15 minutes');}});
 const disableMode=async()=>{await devtoolsService.disableMode(clusterId);setOperationMode(false);message.success('Operation mode disabled');};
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

