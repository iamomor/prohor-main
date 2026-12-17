import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { AxeBuilder } from '@axe-core/playwright';

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? 'msedge' });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 1000 }, locale: 'bn-BD' });
  const page = await context.newPage();
  page.setDefaultNavigationTimeout(180000);
  const observations = Array.from({ length: 31 }, (_, index) => ({
    id: `synthetic-${index}`, subject: 'mother', pregnancy_id: 'p', kind: 'weight',
    value: String(60 + index / 10), unit: 'kg', observed_at: '2026-12-16T06:00:00Z',
    source: 'self_reported', verification: 'unverified',
  }));
  await page.route('**/api/jibonrekha', route => route.fulfill({ json: {
    pregnancies: [{ id: 'p', label: 'Synthetic', estimated_due_date: '2027-04-07', last_menstrual_period_date: null }],
    babies: [], observations, conditions: [], symptomNotes: [], corrections: [], visits: [],
  } }));
  await page.route('**/api/google-health/connection', route => route.fulfill({ json: { connection: null } }));
  await page.goto((process.env.PROHOR_TEST_URL ?? 'http://localhost:3000') + '/qa-jibonrekha-local?area=care', { waitUntil: 'domcontentloaded' });
  await page.locator('.jr-areas a[href="?area=care"]').click();
  await page.locator('.jr-prep-list').getByRole('button', { name: /ডাক্তার দেখানোর আগে/ }).click();
  const group = page.locator('.jr-visit-record-group').first();
  const parent = group.locator('> label input');
  await parent.focus();
  await page.keyboard.press('Space');
  await group.locator('summary').click();
  const values = group.locator('li input');
  await expect(values).toHaveCount(31);
  assert.equal(await values.evaluateAll(inputs => inputs.every(input => input.checked)), true);
  await values.last().uncheck();
  assert.equal(await parent.evaluate(input => input.indeterminate), true);
  await page.getByRole('button', { name: 'সারাংশ দেখুন', exact: true }).click();
  await expect(page.getByRole('dialog').locator('tbody tr')).toHaveCount(30);
  await page.keyboard.press('Escape');
  await parent.focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('Space');
  assert.equal(await values.evaluateAll(inputs => inputs.every(input => !input.checked)), true);
  await expect(page.locator('.jr-visit-record-group').last().locator('> label input')).toBeDisabled();
  await expect(page.getByRole('checkbox', { name: 'এখন যে ওষুধ খাচ্ছি (নিজে নিশ্চিত করেছি)', exact: true })).toBeDisabled();
  await page.setViewportSize({ width: 320, height: 900 });
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'visit preparation reflows with enlarged text');
  await group.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(values.first()).toBeHidden();
  await page.keyboard.press('Enter');
  await expect(values.first()).toBeVisible();
  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  assert.deepEqual(accessibility.violations.map(issue => issue.id), [], 'visit preparation axe');
  observations.push({ ...observations[0], id: 'legacy-pressure', kind: 'blood_pressure', value: '112/72', unit: 'mmHg' });
  observations.push({ ...observations[0], id: 'invalid-pressure', kind: 'blood_pressure', value: '112/72x', unit: 'mmHg' });
  await page.goto((process.env.PROHOR_TEST_URL ?? 'http://localhost:3000') + '/qa-jibonrekha-local?area=care', { waitUntil: 'domcontentloaded' });
  await page.locator('.jr-areas a[href="?area=care"]').click();
  await page.locator('.jr-prep-list').getByRole('button', { name: /মাপের তালিকা প্রিন্ট/ }).click();
  await expect(page.locator('.jr-pack-inline-row')).toHaveCount(32);
  const pressure = page.locator('.jr-pack-inline-row').filter({ hasText: '১১২/৭২ mmHg' });
  await pressure.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'দেখে প্রিন্ট বা PDF', exact: true }).click();
  await expect(page.getByRole('dialog').locator('tbody tr')).toHaveCount(1);
  await expect(page.getByRole('dialog')).toContainText('১১২/৭২ mmHg');
  await page.keyboard.press('Escape');
  const options = page.getByRole('button', { name: 'বাছুন: বাছাই, দল ও কাগজের পূর্বরূপ', exact: true });
  await options.press('Enter');
  await expect(options).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(options).toBeFocused();
  await expect(options).toHaveAttribute('aria-expanded', 'false');
  await expect(pressure.getByRole('checkbox')).toBeChecked();
  const privacy = page.locator('.jr-privacy-extra');
  await expect(privacy).toContainText('আপনার ডায়েরি');
  await privacy.locator('summary').press('Enter');
  await expect(privacy).toHaveAttribute('open', '');
  await privacy.locator('summary').press('Enter');
  await expect(privacy).not.toHaveAttribute('open', '');
  console.log('PASS: all 31 values remain reviewable; keyboard group selection, mixed state, exclusion and empty groups work.');
} finally {
  await browser.close();
}
