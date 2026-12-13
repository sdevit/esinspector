import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.request.post(`${mockURL}/__mock/status`, { data: { status: 'green' } });
  const clusters = await page.request.get('http://127.0.0.1:18082/api/clusters');
  if (clusters.ok()) { for (const cluster of await clusters.json()) await page.request.delete(`http://127.0.0.1:18082/api/clusters/${cluster.id}`); }
});

const mockURL = 'http://127.0.0.1:19200';
async function setHealth(page: import('@playwright/test').Page, status: 'green'|'yellow'|'red') {
  await page.request.post(`${mockURL}/__mock/status`, { data: { status } });
  const refresh = page.waitForResponse(response => response.url().includes('/api/clusters/') && response.url().endsWith('/overview') && response.status() === 200);
  await page.getByRole('button', { name: /Refresh/i }).click();
  await refresh;
}

async function connectMock(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.locator('.topbar-actions').getByRole('button', { name: /Add cluster/i }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const name = dialog.getByPlaceholder(/Production cluster/i);
  await expect(name).toBeFocused();
  await name.fill('Inspect E2E ES');
  await dialog.locator('input[name="endpoint"]').fill(mockURL);
  await dialog.getByRole('button', { name: /Test & connect/i }).click();
  await expect(dialog).toBeHidden({ timeout: 15000 });
  await expect(page.getByText('Inspect E2E ES').first()).toBeVisible();
}

test('cluster connection, health states, indices, mapping, shards and recovery', async ({ page }) => {
  await connectMock(page);
  await expect(page.getByText('green', { exact: true }).first()).toBeVisible();
  await setHealth(page, 'yellow');
  await expect(page.getByText('yellow', { exact: true }).first()).toBeVisible();
  await setHealth(page, 'red');
  await expect(page.getByText('red', { exact: true }).first()).toBeVisible();
  await setHealth(page, 'green');

  await page.getByRole('button', { name: /^Indices$/i }).click();
  const indexTable = page.getByRole('region', { name: /Index table/i });
  await expect(indexTable.getByText('metrics-large', { exact: true })).toBeVisible();
  await expect(indexTable.getByText('250,000,000', { exact: true })).toBeVisible();
  await expect(indexTable.getByText('empty-index', { exact: true })).toBeVisible();
  await expect(indexTable.getByText('orders-unassigned', { exact: true })).toBeVisible();
  await page.locator('.virtual-index-row').filter({ hasText: 'logs-2026.12' }).locator('td.is-selectable').evaluate(element => element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
  await expect(page.locator('.virtual-index-detail')).toBeVisible();
  await expect(page.getByText(/Field mapping/i).first()).toBeVisible({ timeout: 10000 });
  await expect(page.getByText(/Raw mapping JSON/i)).toBeVisible();
  await page.getByRole('button', { name: /Columns/i }).click();
  await expect(page.getByRole('dialog', { name: /Visible columns/i })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: /Visible columns/i })).toHaveCount(0);

  await page.getByRole('button', { name: /Shard Analyzer/i }).click();
  await expect(page.getByText(/UNASSIGNED/i).first()).toBeVisible({ timeout: 10000 });
  await page.getByRole('button', { name: /Cluster Explorer/i }).click();
  await expect(page.getByText(/mock-node-1|Node/i).first()).toBeVisible({ timeout: 10000 });
  await page.getByRole('button', { name: /Shard Analyzer/i }).click();
  await expect(page.getByText(/Active recoveries/i)).toBeVisible();
  await expect(page.getByText('logs-2026.12', { exact: true }).last()).toBeVisible();
});

test('proxy save, masked readback, replacement and clear', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Settings/i }).click();
  await expect(page.getByRole('tablist', { name: /Settings sections/i })).toBeVisible();
  await expect(page.getByRole('tab', { name: /Network/i })).toHaveAttribute('aria-selected', 'true');
  const proxy = page.getByLabel(/Proxy URL/i);
  await proxy.fill('http://alice:secret@127.0.0.1:7890?token=hidden#fragment');
  await page.getByRole('button', { name: /Save proxy/i }).click();
  await expect(page.getByRole('status')).toContainText('http://127.0.0.1:7890');
  await expect(page.getByRole('status')).not.toContainText('secret');
  await proxy.fill('http://bob:other@127.0.0.1:7891');
  await page.getByRole('button', { name: /Save proxy/i }).click();
  await expect(page.getByRole('status')).toContainText('http://127.0.0.1:7891');
  await page.getByRole('button', { name: /^Clear$/i }).click();
  await page.getByRole('button', { name: /Save proxy/i }).click();
  await expect(page.getByText(/A global proxy is configured/i)).toHaveCount(0);
});

test('settings tabs, locale, themes, switch, select and responsive layouts', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Settings/i }).click();
  await page.getByRole('tab', { name: /Appearance/i }).click();
  await expect(page.getByRole('tabpanel')).toBeVisible();
  const language = page.getByLabel(/Language/i);
  await language.click();
  await page.getByRole('option', { name: /简体中文/i }).click();
  await expect(page.locator('h1', { hasText: '全局设置' })).toBeVisible();
  await page.getByLabel(/语言/).click();
  await page.getByRole('option', { name: /English/i }).click();
  await expect(page.locator('h1', { hasText: 'Global Settings' })).toBeVisible();
  await page.getByLabel(/Theme/i).click();
  const popup = page.getByRole('listbox');
  await expect(popup).toBeVisible();
  const popupBox = await popup.boundingBox();
  expect(popupBox).not.toBeNull();
  expect(popupBox!.x).toBeGreaterThanOrEqual(0);
  expect(popupBox!.x + popupBox!.width).toBeLessThanOrEqual(1280);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await popup.boundingBox())?.x ?? -1).toBeGreaterThanOrEqual(0);
  const narrowPopup = await popup.boundingBox();
  expect(narrowPopup!.x + narrowPopup!.width).toBeLessThanOrEqual(390);
  await page.getByRole('option', { name: /Light/i }).click();
  await expect(page.locator('.app-shell')).not.toHaveClass(/theme-dark/);
  await page.getByLabel(/Theme/i).click();
  await page.getByRole('option', { name: /Dark/i }).click();
  await expect(page.locator('.app-shell')).toHaveClass(/theme-dark/);
  const sidebarSwitch = page.getByRole('switch', { name: /Collapse sidebar by default/i });
  await sidebarSwitch.click();
  await expect(sidebarSwitch).toHaveAttribute('aria-checked', 'true');
  await expect(sidebarSwitch).toHaveAttribute('data-checked', '');
  await page.getByRole('tab', { name: /Workspace defaults/i }).click();
  await expect(page.getByText(/Preferences are stored in this browser/i)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('tablist', { name: /Settings sections/i })).toBeVisible();
  await page.screenshot({ path: 'test-results/mobile-settings.png', fullPage: true });
});

test('dialog dismissal by Escape, outside click and scroll-safe input', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await page.goto('/');
  await page.locator('.topbar-actions').getByRole('button', { name: /Add cluster/i }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('input[name="name"]')).toBeFocused();
  const dialogBox = await dialog.boundingBox();
  expect(dialogBox).not.toBeNull();
  expect(dialogBox!.height).toBeLessThanOrEqual(568);
  await dialog.locator('input[name="endpoint"]').scrollIntoViewIfNeeded();
  await dialog.locator('input[name="endpoint"]').fill('http://127.0.0.1:19200');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.locator('.topbar-actions').getByRole('button', { name: /Add cluster/i }).click();
  await expect(dialog).toBeVisible();
  await page.locator('.ui-dialog-backdrop').click({ position: { x: 5, y: 5 } });
  await expect(dialog).toBeHidden();
});


test('extended performance retention windows and offline evidence export', async ({ page }) => {
  await connectMock(page);
  await page.getByRole('button', { name: /Performance/i }).click();
  await expect(page.getByLabel(/Time range/i)).toBeVisible();
  await page.getByLabel(/Time range/i).click();
  await expect(page.getByRole('option', { name: /Last 2 hours/i })).toBeVisible();
  await expect(page.getByRole('option', { name: /Last 6 hours/i })).toBeVisible();
  await page.getByRole('option', { name: /Last 6 hours/i }).click();
  await expect(page.getByLabel(/Time range/i)).toContainText(/Last 6 hours/i);

  await page.getByRole('button', { name: /Offline Analysis/i }).click();
  await expect(page.getByText(/up to 6 hours of retained performance samples/i)).toBeVisible();
  const clusters = await page.request.get('http://127.0.0.1:18082/api/clusters');
  const cluster = (await clusters.json())[0];
  const history = await page.request.get(`http://127.0.0.1:18082/api/clusters/${cluster.id}/performance?range=6h`);
  expect(history.ok()).toBeTruthy();
  expect((await history.json()).retention_minutes).toBe(360);
});
