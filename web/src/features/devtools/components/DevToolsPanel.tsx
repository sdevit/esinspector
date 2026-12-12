import React, { useEffect, useState } from 'react';
import { formatTime, formatDateTime } from '@/shared/lib/format';
import '@/shared/i18n/features';
import i18n from '@/shared/i18n';
import { Dialog } from '@base-ui/react/dialog';
import { toast } from 'sonner';
import { ShieldCheck, Copy, Play, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { devtoolsService } from '../services/devtools';
const t = i18n.getFixedT(null, 'features');

const DEVTOOLS_SNIPPETS = [
 {label:"Cluster health",method:'GET',path:'/_cluster/health',body:'',hint:"查看集群健康状态、节点数和分片分配情况。"},
 {label:"Node stats",method:'GET',path:'/_nodes/stats/jvm,os,process,fs',body:'',hint:"查看 JVM、CPU、进程和磁盘指标。"},
 {label:"Hot threads",method:'GET',path:'/_nodes/hot_threads?threads=10&interval=500ms',body:'',hint:"采集热点线程，定位 CPU 或线程执行热点。"},
 {label:"Shard allocation",method:'GET',path:'/_cat/shards?v=true&bytes=gb',body:'',hint:"查看分片分布、状态和所在节点。"},
 {label:"Largest indices",method:'GET',path:'/_cat/indices?v=true&bytes=gb&s=store.size:desc',body:'',hint:"按存储空间查看最大的索引。"},
 {label:"Search",method:'POST',path:'/logs-*/_search',body:JSON.stringify({size:10,query:{match_all:{}}},null,2),hint:"只读搜索示例。将 logs-* 替换成实际索引或别名。"},
 {label:"Slow queries",method:'POST',path:'/logs-*/_search',body:JSON.stringify({size:0,aggs:{slow_terms:{terms:{field:'service.name.keyword',size:10}}}},null,2),hint:"聚合分析示例，请按实际 mapping 调整字段。"},
 {label:"Field capabilities",method:'GET',path:'/logs-*/_field_caps?fields=*&include_unmapped=true',body:'',hint:"查看跨索引字段类型兼容情况。"},
 {label:"Index segments",method:'GET',path:'/_cat/segments?v=true&bytes=gb',body:'',hint:"观察 segment 数量和大小，辅助分析小 segment 问题。"},
];
function describeDevtoolsPath(path:string,method:string) {
 const p=path.toLowerCase();
 if(p.includes('_cluster/health')) return t("集群健康检查：查看 green / yellow / red 状态、节点数量及未分配分片。");
 if(p.includes('_cluster/allocation/explain')) return t("分片分配诊断：解释指定分片为何无法分配，可配合 POST 请求提交 shard、index 和 primary 参数。");
 if(p.includes('_nodes/hot_threads')) return t("热点线程采样：定位 CPU 密集型线程、长时间运行的线程和线程栈热点。");
 if(p.includes('_nodes/stats')) return t("节点运行指标：查看 JVM、GC、CPU、文件系统、线程池等资源指标。");
 if(p.includes('_cat/shards')) return t("分片清单：重点观察 UNASSIGNED、INITIALIZING、RELOCATING 状态，以及分片在节点间的分布。");
 if(p.includes('_cat/indices')) return t("索引清单：结合 docs.deleted、store.size、pri.store.size 识别索引膨胀和碎片整理候选。");
 if(p.endsWith('_search')) return t("只读搜索：支持 query、aggs、sort、track_total_hits、profile 等 Search API 参数。");
 if(p.endsWith('_count')) return t("文档计数：只返回匹配文档数量，适合验证过滤条件和查询范围。");
 if(p.includes('_field_caps')) return t("字段能力检查：排查跨索引同名字段类型冲突，特别适用于 data stream 和索引别名。");
 if(p.includes('_analyze')) return t("分词分析：使用指定 analyzer / tokenizer 检查文本分词结果。");
 if(p.includes('_segments')) return t("Segment 检查：观察 segment 数量、大小和内存占用，辅助判断小 segment 与 merge 压力。");
 return method==='POST'?t("POST 仅开放白名单中的只读查询与分析 API。请求 Body 必须是合法 JSON。"):t("GET 请求用于读取集群状态、节点、索引和分片信息。可输入 API 路径或选择下方示例。");
}
export function isMutatingDevtoolsRequest(method: string, path: string): boolean {
 const normalizedMethod = method.toUpperCase();
 const normalizedPath = path.toLowerCase();
 return normalizedMethod !== 'GET' && !(normalizedMethod === 'POST' && ['/_search','/_count','/_msearch','/_field_caps','/_validate/query','/_analyze','/_terms_enum','/_rank_eval','/_search_shards','/_cluster/allocation/explain'].some(suffix => normalizedPath.endsWith(suffix)));
}
const Panel = ({ title, children, extra }: { title: string; children: React.ReactNode; extra?: React.ReactNode }) => <section className="rounded-xl border bg-card p-4 shadow-sm"><header className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{title}</h2>{extra}</header>{children}</section>;
const DataTable = ({ columns, rows, empty }: { columns: string[]; rows: React.ReactNode[][]; empty: string }) => rows.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b text-xs text-muted-foreground">{columns.map(column=><th key={column} className="px-3 py-2">{column}</th>)}</tr></thead><tbody>{rows.map((row,index)=><tr key={index} className="border-b last:border-0">{row.map((cell,i)=><td key={i} className="px-3 py-2">{cell}</td>)}</tr>)}</tbody></table></div> : <p className="p-5 text-center text-sm text-muted-foreground">{empty}</p>;

export function DevToolsPanel({clusterId}:{clusterId:number}) {
 const [method,setMethod]=useState(t("GET")); const [path,setPath]=useState('/_cluster/health'); const [body,setBody]=useState('');
 const [result,setResult]=useState<any>(); const [busy,setBusy]=useState(false); const [history,setHistory]=useState<any[]>([]); const [audit,setAudit]=useState<any[]>([]); const [operationMode,setOperationMode]=useState(false); const [modeExpiry,setModeExpiry]=useState(''); const [hint,setHint]=useState(t("选择一个 API 示例，或输入 API 路径。"));
 const [confirmKind,setConfirmKind]=useState<'mutation'|'enable'|null>(null);
 const loadHistory=()=>devtoolsService.history(clusterId).then(setHistory).catch((e:any)=>toast.error(e.message)); const loadAudit=()=>devtoolsService.audit(clusterId).then(setAudit).catch((e:any)=>toast.error(e.message)); const loadMode=()=>devtoolsService.mode(clusterId).then(v=>{setOperationMode(v.enabled);setModeExpiry(v.expires_at)}).catch(()=>{});
 useEffect(()=>{setResult(undefined);loadHistory();loadAudit();loadMode();},[clusterId]);
 const choose=(v:string)=>{const s=DEVTOOLS_SNIPPETS.find(x=>x.path===v);if(s){setMethod(s.method);setPath(s.path);setBody(s.body);setHint(t(s.hint));}};
 const mutation=()=>isMutatingDevtoolsRequest(method,path);
 const execute=async(confirmed=false)=>{if(!path.trim())return;setBusy(true);setResult(undefined);try{const r=await devtoolsService.execute(clusterId,{method,path,body,confirmed});let parsed:any;try{parsed=JSON.parse(r.body)}catch{parsed=r.body};setResult({...r,parsed});loadHistory();if(mutation())loadAudit();}catch(e:any){setResult({error:e.message});loadHistory();if(mutation())loadAudit();}finally{setBusy(false);}};
 const run=()=>{if(mutation()){if(!operationMode){toast.error(t("Operation mode is disabled. Enable it before running a mutating request."));return;}setConfirmKind('mutation');return;}execute(false);};
 const confirm=async()=>{const kind=confirmKind;setConfirmKind(null);if(kind==='mutation')await execute(true);if(kind==='enable'){try{await devtoolsService.enableMode(clusterId);loadMode();toast.warning(t("Operation mode enabled for 15 minutes"));}catch(error){toast.error(error instanceof Error?error.message:t("Could not enable operation mode"));}}};
 const enableMode=()=>setConfirmKind('enable');
 const disableMode=async()=>{try{await devtoolsService.disableMode(clusterId);setOperationMode(false);toast.success(t("Operation mode disabled"));}catch(error){toast.error(error instanceof Error?error.message:t("Could not disable operation mode"));}};
 const restore=(r:any)=>{setMethod(r.method);setPath(r.path);setBody(r.body);setHint(t("已从历史记录恢复请求。"));};
 const copyResponse=async()=>{const value=typeof result?.parsed==='string'?result.parsed:JSON.stringify(result?.parsed,null,2);try{await navigator.clipboard.writeText(value);toast.success(t("Response copied"));}catch{toast.error(t("Clipboard access is unavailable"));}};
 return <div className="devtools-layout space-y-4">
  <Panel title={t("Console")} extra={<div className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2 py-1 text-xs ${operationMode?'bg-red-500/10 text-red-600':'bg-blue-500/10 text-blue-600'}`}>{operationMode?t("Operation mode"):t("Guided mode")}</span>{operationMode?<><span className="text-xs text-muted-foreground">{t("Expires")} {modeExpiry?formatTime(new Date(modeExpiry)):t("soon")}</span><Button variant="destructive" size="sm" onClick={disableMode}>{t("Disable operations")}</Button></>:<Button variant="destructive" size="sm" onClick={enableMode}>{t("Enable operation mode")}</Button>}</div>}>
   <div className="devtools-toolbar flex flex-wrap gap-2"><label className="sr-only" htmlFor="devtools-method">{t("HTTP method")}</label><select id="devtools-method" className="h-9 rounded-md border bg-background px-2 text-sm" value={method} onChange={event=>{setMethod(event.target.value);setHint(describeDevtoolsPath(path,event.target.value));}}>{[t("GET"),t("POST"),t("PUT"),t("PATCH"),t("DELETE")].map(value=><option key={value}>{value}</option>)}</select><div className="min-w-52 flex-1"><label className="sr-only" htmlFor="devtools-path">{t("API path")}</label><input id="devtools-path" list="devtools-snippets" className="h-9 w-full rounded-md border bg-background px-3 font-mono text-sm" placeholder="/_cluster/health" value={path} onChange={event=>{setPath(event.target.value);setHint(describeDevtoolsPath(event.target.value,method));}} onKeyDown={event=>{if(event.key==='Enter')run();}}/><datalist id="devtools-snippets">{DEVTOOLS_SNIPPETS.map(item=><option key={item.label} value={item.path}>{t(item.label)}</option>)}</datalist></div><Button onClick={run} disabled={busy}><Play size={14}/>{busy?t("Running…"):t("Run")}</Button></div>
   <div className="devtools-hint my-3 flex items-start gap-2 text-sm text-muted-foreground"><ShieldCheck size={16}/><span>{hint}</span></div>
   {method==='POST'&&<label className="mb-2 block text-sm font-medium" htmlFor="devtools-body">{t("Request body")} <span className="text-muted-foreground">{t("JSON")}</span></label>}
   {method==='POST'&&<textarea id="devtools-body" className="devtools-code min-h-48 w-full rounded-md border bg-muted/30 p-3 font-mono text-sm" value={body} onChange={event=>setBody(event.target.value)} spellCheck={false} placeholder={'{\n  "query": { "match_all": {} }\n}'}/>}
   <div className="devtools-examples my-3 flex flex-wrap items-center gap-2"><span className="text-xs text-muted-foreground">{t("Examples")}</span>{DEVTOOLS_SNIPPETS.map(item=><Button key={item.label} variant="ghost" size="sm" onClick={()=>choose(item.path)}>{t(item.label)}</Button>)}</div>
   <div role="note" className="rounded-lg border border-blue-500/30 bg-blue-500/5 p-3 text-sm"><strong>{t("Guided safety policy")}</strong><p className="mt-1 text-muted-foreground">{t("GET and allowlisted read-only POST requests run directly. Other methods and mutating POST APIs require operation mode plus a separate confirmation for every request. Every operation attempt is recorded in the audit log.")}</p></div>
  </Panel>
  <Panel title={t("Response")} extra={result?.status&&<div className="flex items-center gap-2"><span className={`rounded-full px-2 py-1 text-xs ${result.status>=200&&result.status<300?'bg-emerald-500/10 text-emerald-600':'bg-red-500/10 text-red-600'}`}>{result.status}</span><span className="text-xs text-muted-foreground">{result.duration_ms} ms</span></div>}>
   {busy?<p className="devtools-empty p-8 text-center text-sm text-muted-foreground">{t("Running request…")}</p>:result?<><div className="mb-2 flex justify-end"><Button variant="outline" size="sm" onClick={copyResponse}><Copy size={14}/>{t("Copy response")}</Button></div><pre className="devtools-response max-h-[32rem] overflow-auto rounded-md bg-muted/50 p-3 text-xs">{result.error||(typeof result.parsed==='string'?result.parsed:JSON.stringify(result.parsed,null,2))}</pre></>:<p className="p-8 text-center text-sm text-muted-foreground">{t("Run a request to inspect the response")}</p>}
  </Panel>
  <Panel title={t("Recent requests")} extra={<span className="text-xs text-muted-foreground">{t("Saved in SQLite · last 100")}</span>}><DataTable columns={[t("Method"),t("API path"),t("Status"),t("Time"),'']} empty={t("No request history yet")} rows={history.map(item=>[<span className="font-mono">{item.method}</span>,<code>{item.path}</code>,item.status_code||'—',`${item.duration_ms} ms`,<Button size="sm" variant="ghost" onClick={()=>restore(item)}><RotateCcw size={13}/>{t("Load")}</Button>])}/></Panel>
  <Panel title={t("Operation audit log")} extra={<span className="text-xs text-muted-foreground">{t("SQLite · last 200 operations")}</span>}><DataTable columns={[t("Time"),t("Request"),t("Status"),t("Outcome"),t("Confirmed"),t("Details")]} empty={t("No operation attempts recorded")} rows={audit.map(item=>[formatDateTime(new Date(item.created_at)),<code>{item.method} {item.path}</code>,item.status_code||'—',<span className="text-xs">{item.outcome}</span>,item.confirmed?t("Yes"):t("No"),item.error||'—'])}/></Panel>
  <Dialog.Root open={!!confirmKind} onOpenChange={open=>{if(!open)setConfirmKind(null);}}><Dialog.Portal><Dialog.Backdrop className="fixed inset-0 z-[100] bg-black/50"/><Dialog.Viewport className="fixed inset-0 z-[100] flex items-center justify-center p-4"><Dialog.Popup className="w-full max-w-xl rounded-xl border bg-background p-5 shadow-xl"><Dialog.Title className="text-lg font-semibold">{confirmKind==='enable'?t("Enable operation mode?"):t("Confirm cluster operation")}</Dialog.Title><Dialog.Description className="mt-2 text-sm text-muted-foreground">{confirmKind==='enable'?t("You are enabling write access in DevTools. Mutating requests require a separate confirmation each time. All attempts and results are recorded in the audit log. The mode expires automatically after 15 minutes and can be disabled at any time."):t("This request may modify or delete cluster data. The request, body, result, timestamp and confirmation will be written to the SQLite audit log.")}</Dialog.Description>{confirmKind==='mutation'&&<div className="mt-4 space-y-2"><p className="font-mono text-sm font-semibold">{method} {path}</p><pre className="operation-preview max-h-48 overflow-auto rounded bg-muted p-3 text-xs">{body||'(empty request body)'}</pre><p className="text-sm text-muted-foreground">{t("Only proceed if you have reviewed the target cluster and request.")}</p></div>}<div className="mt-5 flex justify-end gap-2"><Dialog.Close render={<Button variant="outline">{t("Cancel")}</Button>}/><Button variant="destructive" onClick={confirm}>{confirmKind==='enable'?t("Enable for 15 minutes"):t("I understand, execute")}</Button></div></Dialog.Popup></Dialog.Viewport></Dialog.Portal></Dialog.Root>
 </div>;
}
