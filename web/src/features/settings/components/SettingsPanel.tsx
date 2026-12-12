import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Globe, Palette, PanelsTopLeft, Save, SlidersHorizontal } from 'lucide-react';
import { toast } from '@/components/ui/toast';
import { api } from '@/services/api';
import { useSettingsStore } from '@/shared/store/settings';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { SelectField } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';

const fieldClass = 'mb-2 block text-sm font-medium';
const selectClass = 'w-full max-w-xs';

export function SettingsPanel() {
  const { t } = useTranslation('settings');
  const language = useSettingsStore(s => s.language);
  const setLanguage = useSettingsStore(s => s.setLanguage);
  const theme = useSettingsStore(s => s.theme);
  const setTheme = useSettingsStore(s => s.setTheme);
  const layout = useSettingsStore(s => s.layout);
  const setLayout = useSettingsStore(s => s.setLayout);
  const collapsed = useSettingsStore(s => s.sidebarCollapsed);
  const setCollapsed = useSettingsStore(s => s.setSidebarCollapsed);
  const [proxyURL, setProxyURL] = useState('');
  const [proxyConfigured, setProxyConfigured] = useState(false);
  const [proxyDisplayURL, setProxyDisplayURL] = useState('');
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'network' | 'appearance' | 'workspace'>('network');

  useEffect(() => {
    api.settings()
      .then(value => { setProxyConfigured(value.proxy_configured); setProxyDisplayURL(value.proxy_display_url || ''); })
      .catch(error => toast.error(error instanceof Error ? error.message : t('Could not load settings')));
  }, []);

  const saveProxy = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    try {
      const result = await api.saveSettings(proxyURL);
      setProxyConfigured(result.proxy_configured);
      setProxyDisplayURL(result.proxy_display_url || '');
      toast.success(t('Global proxy saved. It applies to new outbound cluster requests and survives restart.'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('Could not save proxy'));
    } finally { setLoading(false); }
  };

  const tabs = [
    { id: 'network' as const, label: t('Network'), icon: Globe },
    { id: 'appearance' as const, label: t('Appearance'), icon: Palette },
    { id: 'workspace' as const, label: t('Workspace defaults'), icon: PanelsTopLeft },
  ];

  return <div className="settings-page space-y-5">
    <div className="page-heading">
      <div><h1 className="text-2xl font-semibold tracking-tight">{t('Global Settings')}</h1><p className="mt-1 text-sm text-muted-foreground">{t('Application-wide connection, appearance and workspace preferences.')}</p></div>
    </div>
    <div className="settings-tabs" role="tablist" aria-label={t('Settings sections')}>
      {tabs.map(({id,label,icon:Icon}) => <button key={id} id={`settings-tab-${id}`} type="button" role="tab" aria-selected={activeTab===id} aria-controls={`settings-panel-${id}`} className="settings-tab" onClick={()=>setActiveTab(id)}><Icon size={15}/>{label}</button>)}
    </div>
    <section id={`settings-panel-${activeTab}`} role="tabpanel" aria-labelledby={`settings-tab-${activeTab}`} className="settings-tab-panel">
      {activeTab === 'network' && <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><Globe className="size-4" />{t('Network · Global proxy')}</CardTitle><CardDescription>{t('Configure the server-side outbound proxy used by cluster connections and background collection.')}</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-md border border-blue-500/30 bg-blue-500/5 p-3 text-sm"><strong>{t('Server-side outbound proxy')}</strong><p className="mt-1 text-muted-foreground">{t("The proxy is used by all Elasticsearch-compatible cluster connections and background performance collection. Leave empty to use the server's HTTP_PROXY / HTTPS_PROXY environment settings. Changes affect new connections; restart restores the saved configuration.")}</p></div>
          {proxyConfigured && <div role="status" className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm"><strong>{t('A global proxy is configured')}</strong>{proxyDisplayURL && <p className="mt-1 font-mono text-xs">{proxyDisplayURL}</p>}<p className="mt-1 text-muted-foreground">{t('For security, proxy credentials are hidden. The endpoint above omits username, password, query and fragment. Re-enter the full proxy URL only when changing it; use an empty value to disable the application-level proxy.')}</p></div>}
          <form onSubmit={saveProxy} className="settings-form">
            <div><label className={fieldClass} htmlFor="global-proxy-url">{t('Proxy URL')}</label><Input id="global-proxy-url" value={proxyURL} onChange={event => setProxyURL(event.target.value)} placeholder={proxyConfigured ? t('Saved proxy (credentials hidden) — enter a new URL to change') : 'http://127.0.0.1:7890'} autoComplete="off"/><p className="mt-1 text-xs text-muted-foreground">{t('Examples: http://127.0.0.1:7890 · http://user:password@proxy.example:8080 · socks5://127.0.0.1:1080')}</p></div>
            <div className="settings-form-actions"><Button type="button" variant="outline" onClick={() => setProxyURL('')}>{t('Clear')}</Button><Button type="submit" disabled={loading}><Save className="size-4" />{loading ? t('Saving…') : t('Save proxy')}</Button></div>
          </form>
        </CardContent>
      </Card>}
      {activeTab === 'appearance' && <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><Palette className="size-4" />{t('Appearance')}</CardTitle><CardDescription>{t('Choose the visual theme and information density.')}</CardDescription></CardHeader>
        <CardContent className="grid gap-5 sm:grid-cols-2">
          <div><label className={fieldClass} htmlFor="settings-language">{t('Language')}</label><SelectField id="settings-language" className={selectClass} value={language} onValueChange={value => setLanguage(value as typeof language)} options={[{value:"zh-CN",label:t('简体中文')},{value:"en-US",label:t('English')}]} /><p className="mt-1 text-xs text-muted-foreground">{t('Choose the display language.')}</p></div>
          <div><label className={fieldClass} htmlFor="settings-theme">{t('Theme')}</label><SelectField id="settings-theme" className={selectClass} value={theme} onValueChange={value => setTheme(value as typeof theme)} options={[{value:"light",label:t('Light')},{value:"dark",label:t('Dark')},{value:"system",label:t('System')}]} /><p className="mt-1 text-xs text-muted-foreground">{t('System follows the operating system preference.')}</p></div>
          <div><label className={fieldClass} htmlFor="settings-layout">{t('Layout density')}</label><SelectField id="settings-layout" className={selectClass} value={layout} onValueChange={value => setLayout(value as typeof layout)} options={[{value:"comfortable",label:t('Comfortable')},{value:"compact",label:t('Compact')}]} /><p className="mt-1 text-xs text-muted-foreground">{t('Compact mode reduces spacing and navigation width to fit more operational data on screen.')}</p></div>
          <Switch checked={collapsed} onCheckedChange={setCollapsed} label={t('Collapse sidebar by default')} description={t('Use a narrower workspace navigation.')} />
        </CardContent>
      </Card>}
      {activeTab === 'workspace' && <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><PanelsTopLeft className="size-4" />{t('Workspace defaults')}</CardTitle></CardHeader>
        <CardContent><p className="text-sm text-muted-foreground">{t('Preferences are stored in this browser. Network proxy settings are stored in the local Inspect database and apply to all users of this server instance.')}</p></CardContent>
      </Card>}
    </section>
  </div>;
}
