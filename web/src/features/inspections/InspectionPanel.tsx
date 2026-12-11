import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Card, Empty, Select, Space, Table, Tag, Typography, message } from 'antd';
const { Text } = Typography;
import { ReloadOutlined } from '@ant-design/icons';
import { api } from '@/services/api';

export function InspectionPanel({clusterId,onRun}:{clusterId:number;onRun:()=>Promise<void>}) {
 const queryClient=useQueryClient();
 const historyQuery=useQuery({queryKey:['cluster',clusterId,'inspection-history'],queryFn:()=>api.history(clusterId),enabled:!!clusterId});
 const rows=historyQuery.data??[]; const [severity,setSeverity]=useState('all'); const [busy,setBusy]=useState(false);
 const refresh=()=>queryClient.invalidateQueries({queryKey:['cluster',clusterId,'inspection-history']});
 useEffect(()=>{if(historyQuery.error)message.error(historyQuery.error.message)},[historyQuery.error]);
 const run=async()=>{setBusy(true);try{await onRun();await refresh();}finally{setBusy(false);}};
 const expanded=(record:any)=>{let findings:any[]=[];try{findings=JSON.parse(record.findings||'[]')}catch{};const visible=findings.filter(f=>severity==='all'||f.severity===severity);return <div className="finding-list">{visible.length?visible.map((f:any,i:number)=><Alert key={`${f.code}-${i}`} style={{marginBottom:8}} type={f.severity==='critical'?'error':f.severity==='warning'?'warning':'info'} showIcon message={<Space><Tag color={f.severity==='critical'?'red':f.severity==='warning'?'orange':'blue'}>{f.severity.toUpperCase()}</Tag><b>{f.title}</b><Text type="secondary">{f.code}</Text></Space>} description={<><div>{f.detail}</div><div style={{marginTop:6}}><b>建议：</b>{f.recommendation}</div>{f.evidence!==undefined&&<pre className="finding-evidence">{JSON.stringify(f.evidence,null,2)}</pre>}</>}/> ):<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No findings in this filter"/>}</div>;};
 return <Card title="Inspection runs" extra={<Space><Select value={severity} onChange={setSeverity} style={{width:130}} options={[{label:'All severities',value:'all'},{label:'Critical',value:'critical'},{label:'Warning',value:'warning'},{label:'Info',value:'info'}]}/><Button icon={<ReloadOutlined/>} onClick={refresh}>Refresh</Button><Button type="primary" loading={busy} onClick={run}>Run full inspection</Button></Space>}><Alert type="info" showIcon style={{marginBottom:16}} message="Baseline inspection" description="Checks cluster health, JVM pressure, unassigned shards, shard density, replica safety, primary shard sizing and deleted-document ratios. Expand a run to review evidence and remediation guidance."/><Table rowKey="id" dataSource={rows} expandable={{expandedRowRender:expanded}} columns={[{title:'Started',dataIndex:'created_at',render:(v:string)=>new Date(v).toLocaleString()},{title:'Findings',dataIndex:'finding_count',sorter:(a:any,b:any)=>a.finding_count-b.finding_count,render:(v:number)=><Tag color={v?'warning':'success'}>{v}</Tag>},{title:'Status',dataIndex:'status',render:(v:string)=><Tag color={v==='completed'?'success':'processing'}>{v}</Tag>}]} locale={{emptyText:<Empty description="No inspections yet. Run a full inspection to establish a baseline."/>}}/></Card>;
}
