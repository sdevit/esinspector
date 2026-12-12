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
assert('Settings use accessible horizontal tabs',
  settings.includes('role="tablist"') && settings.includes('role="tab"') && settings.includes('role="tabpanel"') && settings.includes('aria-controls') && settings.includes('aria-labelledby'),
  'settings sections must use linked tab and tabpanel semantics');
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
