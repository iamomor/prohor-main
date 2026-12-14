// Isolated UI fixtures only: all account/care writes are intercepted by Playwright.
import { chromium, expect as baseExpect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';
const baseURL = process.env.PROHOR_TEST_URL || 'http://localhost:3040';
const output = 'test-results/bondhon-prototype';
const expect = baseExpect.configure({ timeout: 20000 });
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const envelope = data => ({ data, requestId: uuid(99), contractVersion: '1' });

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => localStorage.setItem('prohor-access-preferences-v1', JSON.stringify({ language: 'en', theme: 'morning-mist', _schemaVersion: 4 })));
    const now = Date.now();
    const request = {
      id: uuid(3), ownerUserId: uuid(1), recipientUserId: uuid(2), purpose: 'Prepare for a visit',
      message: 'Synthetic visit preparation', method: 'text', consentGrantIds: [], status: 'delivered', providerMode: 'simulated',
      dataMode: 'synthetic', revision: 1, createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString(),
      coordination: { termsVersion: 'bondhon-demo-2026-11-19', expiresAt: new Date(now + 86400000).toISOString(),
        approvedAt: new Date(now).toISOString(), revokedAt: null, version: 1, allowReplies: false, language: 'en', accommodations: [] },
    };
    let releaseRefresh;
    let reads = 0;
    await page.route('**/api/care-requests?*', async route => {
      reads++;
      if (reads === 2) await new Promise(resolve => { releaseRefresh = resolve; });
      await route.fulfill({ json: envelope({ items: [request], nextCursor: null }) });
    });
    await page.route('**/api/care-recipients', route => route.fulfill({ json: envelope([{ id: uuid(2), displayName: 'Demo provider (synthetic)', providerMode: 'simulated' }]) }));
    await page.route('**/api/care-records', route => route.fulfill({ json: envelope([]) }));
    const connections = ['Rina', 'Mitu'].map((name, index) => ({ id: uuid(10 + index), motherId: uuid(1), supporterId: uuid(20 + index),
      motherName: 'Synthetic mother', supporterName: `${name} (synthetic)`, scopes: ['care_coordination'], status: 'active', expiresAt: new Date(now + 86400000).toISOString() }));
    await page.route('**/auth/account', route => route.fulfill({ json: { connections } }));
    const tasks = [];
    let rejectTask = true;
    let postedTask;
    await page.route('**/api/support-tasks', async route => {
      if (route.request().method() === 'GET') return route.fulfill({ json: { tasks } });
      postedTask = route.request().postDataJSON();
      if (rejectTask) return route.fulfill({ status: 403, json: { code: 'access-denied' } });
      tasks.push({ id: uuid(30), connectionId: postedTask.connectionId, kind: postedTask.kind, note: postedTask.note ?? null,
        noteVisible: postedTask.noteVisible, status: 'assigned', createdAt: new Date(now).toISOString(), acknowledgedAt: null,
        completedAt: null, cancelledAt: null, mine: true, connectionActive: true });
      return route.fulfill({ json: { ok: true } });
    });
    await page.goto(`${baseURL}/bondhon-visual-check`, { timeout: 120000 });
    await expect(page.getByRole('heading', { name: 'The people who help you' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Manage', exact: true })).toBeVisible();
    await page.screenshot({ path: `${output}/home-desktop.png`, fullPage: true });
    // Returning to a visible tab uses the same background load as the polling timer.
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect.poll(() => reads).toBeGreaterThanOrEqual(2);
    await expect(page.getByRole('button', { name: 'Manage', exact: true })).toBeVisible();
    await expect(page.getByText('Checking your sharing…', { exact: true })).toHaveCount(0);
    releaseRefresh();

    const familyTrigger = page.getByRole('button', { name: 'Ask family for a task', exact: false });
    await familyTrigger.click();
    let dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Ask family for a hand' })).toBeVisible();
    await dialog.getByRole('radio', { name: 'Mitu (synthetic)', exact: true }).check();
    await dialog.getByRole('radio', { name: 'Hospital bag', exact: true }).check();
    await dialog.getByLabel('Note (optional)', { exact: true }).fill('Please call the night before.');
    await page.screenshot({ path: `${output}/family-desktop.png` });
    await dialog.getByRole('button', { name: 'Ask Mitu (synthetic)', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText("can't take tasks");
    await expect(dialog.getByRole('textbox', { name: 'Note (optional)', exact: true })).toHaveValue('Please call the night before.');
    rejectTask = false;
    await dialog.getByRole('button', { name: 'Ask Mitu (synthetic)', exact: true }).click();
    await expect(dialog).not.toBeVisible();
    expect(postedTask).toEqual({ action: 'assign', connectionId: uuid(11), kind: 'hospital_bag', note: 'Please call the night before.', noteVisible: true });
    await expect(familyTrigger).toBeFocused();

    await page.getByRole('button', { name: 'Prepare for a visit', exact: false }).first().click();
    dialog = page.getByRole('dialog', { name: 'New request', exact: true });
    await expect(dialog.getByLabel('Your message', { exact: true })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Continue', exact: true })).toBeDisabled();
    await page.screenshot({ path: `${output}/wizard-closed-desktop.png` });
    await dialog.getByRole('tab', { name: 'Symbols', exact: false }).click();
    await dialog.getByRole('button', { name: 'Visit', exact: true }).click();
    await dialog.getByRole('tab', { name: 'Speak', exact: false }).click();
    await dialog.locator('div[class*="_pane__"]').evaluate(element => { element.scrollTop = 360; });
    await dialog.getByRole('button', { name: 'Voice help', exact: true }).click();
    await expect(dialog.getByRole('group', { name: 'Voice help', exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Voice help', exact: true }).click();
    await page.screenshot({ path: `${output}/speech-desktop.png` });
    await dialog.getByRole('tab', { name: 'Symbols', exact: false }).focus();
    await page.keyboard.press('ArrowLeft');
    await expect(dialog.getByRole('tab', { name: 'Sentences', exact: false })).toHaveAttribute('aria-selected', 'true');
    await dialog.getByRole('tab', { name: 'Symbols', exact: false }).click();
    await expect(dialog.getByRole('status').filter({ hasText: /^Visit$/ })).toBeVisible();
    await page.screenshot({ path: `${output}/symbols-desktop.png` });
    await dialog.getByRole('button', { name: 'Add to my message', exact: true }).click();
    await expect(dialog.getByLabel('Your message', { exact: true })).toHaveValue('Visit.');
    await dialog.getByRole('radio', { name: 'Prepare for a visit', exact: true }).check();
    await expect(dialog.getByRole('button', { name: 'Continue', exact: true })).toBeEnabled();
    for (const width of [320, 360, 390, 430, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      const overflow = await dialog.evaluate(element => element.scrollWidth > innerWidth + 1);
      expect(overflow, `Dialog overflow at ${width}px`).toBe(false);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: `${output}/wizard-mobile.png` });
    await page.setViewportSize({ width: 1440, height: 1000 });
    const axe = await new AxeBuilder({ page }).include('dialog[open]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    fs.writeFileSync(`${output}/axe.json`, JSON.stringify(axe.violations, null, 2));
    expect(axe.violations.map(item => item.id)).toEqual([]);
    await dialog.getByRole('link', { name: 'Warning signs', exact: true }).click();
    const confirm = page.getByRole('dialog', { name: 'Leave this draft?', exact: true });
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: 'Discard draft', exact: true }).focus();
    await page.keyboard.press('Tab');
    // Native dialog may cycle through browser chrome; it must never focus the outer sheet.
    expect(await dialog.evaluate(element => !element.contains(document.activeElement) || !!document.activeElement.closest('dialog[aria-describedby]'))).toBe(true);
    await confirm.getByRole('button', { name: 'Keep editing', exact: true }).click();
    // Confirm browser focus wraps inside the sheet.
    await dialog.getByRole('button', { name: 'Save draft and close', exact: true }).focus();
    await page.keyboard.press('Shift+Tab');
    expect(await dialog.evaluate(element => element.contains(document.activeElement))).toBe(true);
    await dialog.getByRole('button', { name: 'Save draft and close', exact: true }).click();
    expect(errors).toEqual([]);
    console.log('PASS: loaded sharing survives a pending poll; family API payload and failure recovery; prototype trays; retained symbols; keyboard tabs/focus; eight viewport widths; axe.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
