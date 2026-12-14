(async () => {
  const { chromium } = await import('@playwright/test');
  const fs = await import('node:fs');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.addInitScript(() => localStorage.setItem('prohor-access-preferences-v1', JSON.stringify({ language: 'en', theme: 'morning-mist', _schemaVersion: 4 })));
  await page.route('**/api/care-requests*', route => route.fulfill({ json: { data: { items: [], nextCursor: null }, requestId: '00000000-0000-4000-8000-000000000002', contractVersion: '1' } }));
  await page.route('**/api/care-recipients', route => route.fulfill({ json: { data: [], requestId: '00000000-0000-4000-8000-000000000002', contractVersion: '1' } }));
  await page.route('**/api/care-records', route => route.fulfill({ json: { data: [], requestId: '00000000-0000-4000-8000-000000000002', contractVersion: '1' } }));
  await page.route('**/api/support-tasks', route => route.fulfill({ json: { tasks: [] } }));
  await page.route('**/auth/account', route => route.fulfill({ json: { connections: [] } }));
  await page.goto('http://127.0.0.1:3040/bondhon-visual-check', { timeout: 120000 });
  await page.getByRole('button', { name: 'Ask family for a task' }).click();
  await page.getByRole('dialog').waitFor();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Prepare for a visit', exact: false }).first().click();
  await page.getByRole('tab', { name: 'Symbols', exact: false }).click();
  await page.getByRole('button', { name: 'Visit', exact: true }).click();
  await page.getByRole('button', { name: 'Add to my message', exact: true }).click();
  if (await page.getByPlaceholder('Write in your own words.').inputValue() !== 'Visit.') throw Error('Symbol text not inserted');
  fs.mkdirSync('test-results/bondhon-prototype-alignment', { recursive: true });
  await page.screenshot({ path: 'test-results/bondhon-prototype-alignment/symbols-desktop.png' });
  await page.getByRole('tab', { name: 'Speak', exact: false }).first().click();
  await page.screenshot({ path: 'test-results/bondhon-prototype-alignment/speech-desktop.png' });
  await page.getByRole('tab', { name: 'Sentences', exact: false }).click();
  await page.keyboard.press('Tab');
  const focus = await page.evaluate(() => document.activeElement?.closest('[role="tabpanel"]') !== null);
  if (!focus) throw Error('Keyboard cannot reach tray');
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    if (overflow) throw Error(`Overflow at ${width}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'test-results/bondhon-prototype-alignment/mobile.png' });
  console.log('PASS: family dialog, symbol insertion, speech tray, keyboard access, 320/390/768/1440 reflow');
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });


