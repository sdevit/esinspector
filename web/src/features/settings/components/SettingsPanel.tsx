import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, Form, Input, Select, Space, Switch, Typography, message } from 'antd';
import { SaveOutlined, GlobalOutlined, BgColorsOutlined, LayoutOutlined } from '@ant-design/icons';
import { api } from '@/services/api';
import { useSettingsStore } from '@/shared/store/settings';
const { Text, Title } = Typography;
export function SettingsPanel() {
 const theme = useSettingsStore(s => s.theme); const setTheme = useSettingsStore(s => s.setTheme);
 const layout = useSettingsStore(s => s.layout); const setLayout = useSettingsStore(s => s.setLayout);
 const collapsed = useSettingsStore(s => s.sidebarCollapsed); const setCollapsed = useSettingsStore(s => s.setSidebarCollapsed);
 const [proxyURL, setProxyURL] = useState(''); const [proxyConfigured, setProxyConfigured] = useState(false); const [loading, setLoading] = useState(false);
 useEffect(() => { api.settings().then(value => { setProxyConfigured(value.proxy_configured); setProxyURL(value.proxy_url || ''); }).catch(error => message.error(error.message)); }, []);
 const saveProxy = async () => { setLoading(true); try { const result = await api.saveSettings(proxyURL); setProxyConfigured(result.proxy_configured); message.success('Global proxy saved. It applies to new outbound cluster requests and survives restart.'); } catch (error) { message.error(error instanceof Error ? error.message : 'Could not save proxy'); } finally { setLoading(false); } };
 return <div className="settings-page">
  <div className="page-heading"><div><Title level={3}>Global Settings</Title><Text type="secondary">Application-wide connection, appearance and workspace preferences.</Text></div></div>
  <Card title={<Space><GlobalOutlined/>Network · Global proxy</Space>}>
   <Alert type="info" showIcon message="Server-side outbound proxy" description="The proxy is used by all Elasticsearch-compatible cluster connections and background performance collection. Leave empty to use the server's HTTP_PROXY / HTTPS_PROXY environment settings. Changes affect new connections; restart restores the saved configuration." style={{marginBottom:16}}/>
   {proxyConfigured && <Alert type="success" showIcon message="A global proxy is configured" description="For security, saved proxy credentials are never returned to the browser. Re-enter the full proxy URL only when changing it; use an empty value to disable the application-level proxy." style={{marginBottom:12}}/>}
   <Form layout="vertical" onFinish={saveProxy}><Form.Item label="Proxy URL" extra="Examples: http://127.0.0.1:7890 · http://user:password@proxy.example:8080 · socks5://127.0.0.1:1080"><Input value={proxyURL} onChange={event => setProxyURL(event.target.value)} placeholder={proxyConfigured ? 'Saved proxy (credentials hidden) — enter a new URL to change' : 'http://127.0.0.1:7890'} autoComplete="off"/></Form.Item><Space><Button type="primary" htmlType="submit" icon={<SaveOutlined/>} loading={loading}>Save proxy</Button><Button onClick={()=>{setProxyURL('');}}>Clear</Button></Space></Form>
  </Card>
  <Card title={<Space><BgColorsOutlined/>Appearance</Space>}>
   <Form layout="vertical"><Form.Item label="Theme" extra="System follows the operating system preference."><Select value={theme} onChange={setTheme} options={[{label:'Light',value:'light'},{label:'Dark',value:'dark'},{label:'System',value:'system'}]} style={{maxWidth:320}}/></Form.Item><Form.Item label="Layout density" extra="Compact mode reduces spacing and navigation width to fit more operational data on screen."><Select value={layout} onChange={setLayout} options={[{label:'Comfortable',value:'comfortable'},{label:'Compact',value:'compact'}]} style={{maxWidth:320}}/></Form.Item><Form.Item label="Collapse sidebar by default"><Switch checked={collapsed} onChange={setCollapsed}/></Form.Item></Form>
  </Card>
  <Card title={<Space><LayoutOutlined/>Workspace defaults</Space>}><Text type="secondary">Preferences are stored in this browser. Network proxy settings are stored in the local ESInspector database and apply to all users of this server instance.</Text></Card>
 </div>;
}
