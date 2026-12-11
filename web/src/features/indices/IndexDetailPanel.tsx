import React, { useEffect, useState } from 'react';
import { Card, Col, Collapse, Empty, Row, Space, Spin, Statistic, Table, Tree, Typography, message } from 'antd';
const { Text } = Typography;
import { api } from '@/services/api';
import { formatBytes } from '@/shared/lib/format';

export function IndexDetailPanel({clusterId,name}:{clusterId:number;name:string}) {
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

