const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '../src');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const checks = [];
function assert(name, condition, detail) {
  checks.push({ name, passed: Boolean(condition), detail });
}

const app = read('pages/index.tsx');
const switchSource = read('components/ui/switch.tsx');
const switchCSS = read('pages/style.less') + read('styles/globals.css');
const dialogCSS = read('pages/style.less') + read('styles/globals.css');
const settings = read('features/settings/components/SettingsPanel.tsx');
const select = read('components/ui/select.tsx');
const apiServer = fs.readFileSync(path.join(__dirname, '../../internal/httpapi/server.go'), 'utf8');

const nav = [...app.matchAll(/\{ key: '([^']+)', label: t\('[^']+'\), icon: (\w+) \}/g)];
const iconByKey = new Map(nav.map(([, key, icon]) => [key, icon]));
assert('Navigation icons are unique', new Set(nav.map(([, , icon]) => icon)).size === nav.length,
  [...iconByKey].map(([key, icon]) => `${key}:${icon}`).join(', '));
assert('DevTools and Settings have distinct icons', iconByKey.get('devtools') !== iconByKey.get('settings'),
  `devtools=${iconByKey.get('devtools')}, settings=${iconByKey.get('settings')}`);
assert('Switch exposes one consistent visual and accessibility state',
  /data-checked=\{checked \? '' : undefined\}/.test(switchSource) && /aria-checked=\{checked\}/.test(switchSource) && switchCSS.includes('.ui-switch[data-checked]'),
  'aria-checked, data-checked and checked-state styling must stay synchronized');
assert('Select popup repositions on scroll and resize',
  select.includes("window.addEventListener('scroll',onViewportChange,true)") && select.includes("window.addEventListener('resize',onViewportChange)"),
  'fixed-position listboxes must track their trigger when viewport or scroll containers move');
assert('Settings use accessible right-rail navigation',
  settings.includes('role="tablist"') && settings.includes('aria-orientation="vertical"') && settings.includes('role="tab"') && settings.includes('role="tabpanel"') && settings.includes('aria-controls') && settings.includes('aria-labelledby') && read('pages/style.less').includes('.settings-tabs {\n  position:sticky'),
  'settings sections must use linked tab semantics and a sticky right-side navigation rail');
assert('Sidebar is discoverable by default and supports a compact rail',
  read('shared/store/settings.ts').includes('sidebarCollapsed: false') && read('pages/style.less').includes('.app-sider { transition: none !important; }') && read('styles/product-experience.less').includes('@media(max-width:640px)'),
  'first-run navigation must show labels, retain an explicit compact mode and fit narrow viewports without layout animation');
assert('Navigation is grouped by user intent',
  app.includes('navigationGroups') && app.includes('app-menu-group-label') && app.includes("t('MONITOR')") && app.includes("t('ANALYZE')"),
  'the workspace menu must group monitoring, analysis, tools and preferences rather than presenting a flat icon list');
assert('First-run workspace includes a useful, localized connection guide',
  app.includes('welcome-capabilities') && app.includes('welcome-visual') && app.includes('Skip to content'),
  'the empty state must explain the product value and expose a keyboard skip link');
assert('Refresh is an accessible icon-only ghost action',
  /variant="ghost" size="icon" className="topbar-refresh"/.test(app) && /className="topbar-refresh"[^>]*aria-label=/.test(app),
  'refresh must keep its accessible name without a text label or visible outline');
assert('Dialogs ignore outside presses',
  read('components/ClusterDialogs.tsx').includes("eventDetails.reason !== 'outside-press'") && read('components/ui/confirm-dialog.tsx').includes("eventDetails.reason !== 'outside-press'"),
  'modal dialogs stay open until an explicit close action or Escape');
assert('Settings form actions align to the trailing edge',
  /\.settings-form-actions\s*\{[^}]*justify-content:\s*flex-end/s.test(read('pages/style.less')),
  'proxy form actions must be right aligned');
assert('Dialogs preserve content legibility',
  /\.ui-dialog-backdrop\s*\{[^}]*backdrop-filter:\s*none\s*!important/s.test(dialogCSS) && /\.ui-dialog-popup[^}]*backdrop-filter:\s*none/s.test(dialogCSS),
  'modal backdrop and popup must not blur form labels or controls');
assert('Cluster breadcrumb fallback is localized', !/currentCluster\?\.name\s*\|\|\s*'Cluster'/.test(app),
  'do not hardcode the English Cluster fallback in a localized breadcrumb');
assert('Settings heading is not mislabeled as DevTools', app.includes("active==='settings'?t('Global Settings')"),
  'each workspace section must render its own page title');
assert('Proxy endpoint is visible without disclosing credentials', apiServer.includes('safeProxyDisplayURL(proxyURL)') && apiServer.includes('u.User = nil') && apiServer.includes('u.RawQuery = \"\"'),
  'show scheme/host while stripping userinfo, query and fragment from the browser response');

let failed = false;
for (const check of checks) {
  console.log(`${check.passed ? 'PASS' : 'FAIL'} ${check.name}${check.detail ? ` — ${check.detail}` : ''}`);
  failed ||= !check.passed;
}
console.log(`UI quality gate: ${checks.filter(check => check.passed).length}/${checks.length} checks passed.`);
if (failed) process.exit(1);
