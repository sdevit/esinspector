import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Globe, Palette, PanelsTopLeft, Save } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/services/api';
import { useSettingsStore } from '@/shared/store/settings';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

const fieldClass = 'mb-2 block text-sm font-medium';
const selectClass = 'h-9 w-full max-w-xs rounded-md border bg-background px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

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
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.settings()
      .then(value => { setProxyConfigured(value.proxy_configured); setProxyURL(value.proxy_url || ''); })
      .catch(error => toast.error(error instanceof Error ? error.message : t('Could not load settings')));
  }, []);

  const saveProxy = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    try {
      const result = await api.saveSettings(proxyURL);
      setProxyConfigured(result.proxy_configured);
      toast.success(t('Global proxy saved. It applies to new outbound cluster requests and survives restart.'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('Could not save proxy'));
    } finally { setLoading(false); }
  };

  return <div className="settings-page space-y-5">
    <div className="page-heading">
      <div><h1 className="text-2xl font-semibold tracking-tight">{t('Global Settings')}</h1><p className="mt-1 text-sm text-muted-foreground">{t('Application-wide connection, appearance and workspace preferences.')}</p></div>
    </div>

    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2"><Globe className="size-4" />{t('Network · Global proxy')}</CardTitle><CardDescription>{t('Configure the server-side outbound proxy used by cluster connections and background collection.')}</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-md border border-blue-500/30 bg-blue-500/5 p-3 text-sm"><strong>{t('Server-side outbound proxy')}</strong><p className="mt-1 text-muted-foreground">{t('The proxy is used by all Elasticsearch-compatible cluster connections and background performance collection. Leave empty to use the server\'s HTTP_PROXY / HTTPS_PROXY environment settings. Changes affect new connections; restart restores the saved configuration.')}</p></div>
        {proxyConfigured && <div role="status" className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm"><strong>{t('A global proxy is configured')}</strong><p className="mt-1 text-muted-foreground">{t('For security, saved proxy credentials are never returned to the browser. Re-enter the full proxy URL only when changing it; use an empty value to disable the application-level proxy.')}</p></div>}
        <form onSubmit={saveProxy} className="space-y-3">
          <div><label className={fieldClass} htmlFor="global-proxy-url">{t('Proxy URL')}</label><Input id="global-proxy-url" value={proxyURL} onChange={event => setProxyURL(event.target.value)} placeholder={proxyConfigured ? t('Saved proxy (credentials hidden) — enter a new URL to change') : 'http://127.0.0.1:7890'} autoComplete="off"/><p className="mt-1 text-xs text-muted-foreground">{t('Examples: http://127.0.0.1:7890 · http://user:password@proxy.example:8080 · socks5://127.0.0.1:1080')}</p></div>
          <div className="flex gap-2"><Button type="submit" disabled={loading}><Save className="size-4" />{loading ? t('Saving…') : t('Save proxy')}</Button><Button type="button" variant="outline" onClick={() => setProxyURL('')}>{t('Clear')}</Button></div>
        </form>
      </CardContent>
    </Card>

    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2"><Palette className="size-4" />{t('Appearance')}</CardTitle><CardDescription>{t('Choose the visual theme and information density.')}</CardDescription></CardHeader>
      <CardContent className="grid gap-5 sm:grid-cols-2">
        <div><label className={fieldClass} htmlFor="settings-language">{t('Language')}</label><select id="settings-language" className={selectClass} value={language} onChange={event => setLanguage(event.target.value as typeof language)}><option value="zh-CN">{t('简体中文')}</option><option value="en-US">{t('English')}</option></select><p className="mt-1 text-xs text-muted-foreground">{t('Choose the display language.')}</p></div>
        <div><label className={fieldClass} htmlFor="settings-theme">{t('Theme')}</label><select id="settings-theme" className={selectClass} value={theme} onChange={event => setTheme(event.target.value as typeof theme)}><option value="light">{t('Light')}</option><option value="dark">{t('Dark')}</option><option value="system">{t('System')}</option></select><p className="mt-1 text-xs text-muted-foreground">{t('System follows the operating system preference.')}</p></div>
        <div><label className={fieldClass} htmlFor="settings-layout">{t('Layout density')}</label><select id="settings-layout" className={selectClass} value={layout} onChange={event => setLayout(event.target.value as typeof layout)}><option value="comfortable">{t('Comfortable')}</option><option value="compact">{t('Compact')}</option></select><p className="mt-1 text-xs text-muted-foreground">{t('Compact mode reduces spacing and navigation width to fit more operational data on screen.')}</p></div>
        <label className="flex cursor-pointer items-center gap-3 text-sm"><input type="checkbox" className="size-4 accent-primary" checked={collapsed} onChange={event => setCollapsed(event.target.checked)}/><span><span className="block font-medium">{t('Collapse sidebar by default')}</span><span className="text-xs text-muted-foreground">{t('Use a narrower workspace navigation.')}</span></span></label>
      </CardContent>
    </Card>

    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2"><PanelsTopLeft className="size-4" />{t('Workspace defaults')}</CardTitle></CardHeader>
      <CardContent><p className="text-sm text-muted-foreground">{t('Preferences are stored in this browser. Network proxy settings are stored in the local ESInspector database and apply to all users of this server instance.')}</p></CardContent>
    </Card>
  </div>;
}
