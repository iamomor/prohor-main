import { expect, test } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import AxeBuilder from "@axe-core/playwright";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("prohor-access-preferences-v1", JSON.stringify({ _schemaVersion: 4, theme: "morning-mist", language: "bn" }));
    if (!localStorage.getItem("prohor-barta-night-v1")) localStorage.setItem("prohor-barta-night-v1", "off");
  });
});

for (const [width, height] of [[320, 568], [360, 844], [390, 844], [430, 932], [568, 320], [640, 360], [641, 360], [768, 1024], [820, 1180], [1024, 768], [1180, 820], [1280, 720], [1366, 768], [1440, 900], [1920, 1080], [2560, 1440]]) {
  test(`Barta prototype layout and keyboard paths at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/ask");
    const settings = page.locator("[data-barta-settings]");
    await expect(settings).toBeEnabled();
    await settings.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByLabel(/Answer language|উত্তরের ভাষা/)).toBeVisible();
    await page.getByLabel(/Answer language|উত্তরের ভাষা/).selectOption("en");
    await page.keyboard.press("Escape");
    await expect(settings).toBeFocused();
    const input = page.locator("#barta-question");
    await input.fill("My editable draft");
    const pictures = page.locator("#barta-symbol-toggle");
    await pictures.press("Enter");
    await expect(page.locator("#barta-symbol-body")).toBeVisible();
    await expect(input).toBeHidden();
    if (width <= 640) await page.keyboard.press("Escape");
    else await pictures.press("Enter");
    await expect(input).toHaveValue("My editable draft");
    await expect(input).toBeVisible();
    if (height <= 500) {
      const card = await page.locator('[class*="wChat"]').boundingBox();
      expect(card!.height).toBeLessThan(480);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
  });
}

for (const [width, height] of [[1280, 720], [1366, 768]]) {
  test(`picture board tiles are fully visible and tappable at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/ask");
    await page.locator("#barta-symbol-toggle").click();
    const board = page.locator("#barta-symbol-body");
    await expect(board).toBeVisible();
    const tabs = board.locator('[data-aac="categories"] [role="tab"]');
    await expect(tabs).toHaveCount(5);
    const metrics = await board.evaluate((body) => {
      const tile = body.querySelector<HTMLElement>('[data-aac="tiles"] > button');
      const tablist = body.querySelector<HTMLElement>('[data-aac="categories"] [role="tablist"]');
      if (!tile || !tablist) return null;
      // Scroll only the window (never the tray's own scrollers) so the
      // board top is in the viewport for the hit test below.
      window.scrollBy(0, body.getBoundingClientRect().top);
      const bodyBox = body.getBoundingClientRect();
      const tileBox = tile.getBoundingClientRect();
      const listBox = tablist.getBoundingClientRect();
      const tabBoxes = [...tablist.querySelectorAll<HTMLElement>('[role="tab"]')].map((tab) => tab.getBoundingClientRect());
      const hit = document.elementFromPoint(tileBox.x + tileBox.width / 2, tileBox.y + tileBox.height / 2);
      return {
        tileHeight: tileBox.height,
        tileInsideBody: tileBox.top >= bodyBox.top - 1 && tileBox.bottom <= bodyBox.bottom + 1
          && tileBox.left >= bodyBox.left - 1 && tileBox.right <= bodyBox.right + 1,
        hitIsTile: hit !== null && (hit === tile || tile.contains(hit)),
        tablistScrollsX: tablist.scrollWidth > tablist.clientWidth + 1,
        tabsInsideList: tabBoxes.every((box) => box.left >= listBox.left - 1 && box.right <= listBox.right + 1),
      };
    });
    expect(metrics).not.toBeNull();
    expect(metrics!.tileHeight).toBeGreaterThanOrEqual(44);
    expect(metrics!.tileInsideBody, "first tile row fully inside the tray body, not clipped").toBe(true);
    expect(metrics!.hitIsTile, "tile centre hit-tests to the tile itself").toBe(true);
    expect(metrics!.tablistScrollsX, "category tabs need no horizontal scrolling").toBe(false);
    expect(metrics!.tabsInsideList, "all five category tabs visible inside the tablist").toBe(true);
  });
}

test("welcome suggestion sends in one tap and clears the draft", async ({ page }) => {
  let posts = 0;
  page.on("request", request => {
    if (request.url().endsWith("/api/ai/chat") && request.method() === "POST") posts++;
  });
  await page.goto("/ask");
  const settings = page.locator("[data-barta-settings]");
  await settings.click();
  await page.getByLabel(/Answer language|উত্তরের ভাষা/).selectOption("en");
  await settings.click();
  await page.getByRole("button", { name: "See more questions" }).press("Enter");
  await expect(page.locator("#barta-more-starters")).toBeVisible();
  await page.getByRole("button", { name: "What is ANC?", exact: true }).click();
  await expect(page.getByText("ANC stands for antenatal care.", { exact: false }).first()).toBeVisible();
  await expect(page.locator("#barta-question")).toHaveValue("");
  expect(posts).toBe(1);
});

test("phone menu opens a modal and picture selections survive switching to desktop and back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/ask");
  const menu = page.locator("[data-barta-settings]");
  await expect(menu).toHaveAttribute("data-ready", "true");
  await menu.press("Enter");
  const sheet = page.getByRole("dialog", { name: "মেনু", exact: true });
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "বার্তা কীভাবে কাজ করে" }).press("Enter");
  await expect(page.locator("#barta-panel-how")).toBeVisible();
  await page.getByRole("button", { name: "কথোপকথনে ফিরুন" }).press("Enter");

  const input = page.locator("#barta-question");
  await input.fill("Draft");
  await page.locator("#barta-symbol-toggle").press("Enter");
  const board = page.locator("#barta-symbol-body");
  const first = board.getByRole("tabpanel").getByRole("button", { pressed: false }).first();
  await first.press("Enter");
  const selected = board.getByRole("tabpanel").getByRole("button", { pressed: true });
  await expect(selected).toHaveCount(1);
  await page.setViewportSize({ width: 1200, height: 900 });
  await expect(board).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(selected).toHaveCount(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("dialog", { name: /ছবি দিয়ে বলুন/ })).toBeVisible();
  await expect(selected).toHaveCount(1);
  await board.getByRole("button", { name: "আমার প্রশ্নে যোগ করুন" }).press("Enter");
  await expect(input).toHaveValue("Draft\n\nআমার ব্যথা হচ্ছে।");
  await expect(input).toBeFocused();
});

test("desktop chat dimensions and typography match the supplied prototype", async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const reference = await context.newPage();
  await reference.setViewportSize({ width: 1440, height: 1000 });
  await reference.goto(pathToFileURL(resolve("prototypes/barta-redesign-prototype.html")).href);
  await reference.evaluate(() => document.fonts.ready);
  const expected = await reference.locator('.win').boundingBox();
  const expectedHeading = await reference.locator('.hello h2').evaluate(el => {
    const style = getComputedStyle(el);
    return { size: style.fontSize, weight: style.fontWeight };
  });
  await page.goto("/ask");
  await expect(page.locator('[data-barta-settings]')).toHaveAttribute("data-ready", "true");
  await page.evaluate(() => document.fonts.ready);
  const actual = await page.locator('[class*="wChat"]').boundingBox();
  // Wider than the prototype on purpose: the rail was narrowed to give the chat room.
  expect(actual!.width).toBeGreaterThanOrEqual(expected!.width);
  // Tall from the first paint, welcome included: the same
  // clamp(720px, 100svh - 96px, 1080px) window a conversation gets
  // (904px at this 1000px viewport), never a squashed welcome-only height
  // that jumps taller once history loads or the board opens.
  expect(actual!.height).toBeCloseTo(904, 0);
  const pinned = await page.locator('[class*="wChat"]').evaluate(card => {
    const cardBox = card.getBoundingClientRect();
    const composer = card.querySelector('[class*="wComposer"]')!.getBoundingClientRect();
    const thread = card.querySelector('[class*="wThread"]')!.getBoundingClientRect();
    const chip = card.querySelector('[class*="wChip"]')!.getBoundingClientRect();
    return {
      composerGap: cardBox.bottom - composer.bottom,
      threadHeight: thread.height,
      chipInsideThread: chip.top >= thread.top && chip.bottom <= thread.bottom,
    };
  });
  expect(pinned.composerGap).toBeLessThanOrEqual(1);
  expect(pinned.threadHeight).toBeGreaterThan(500);
  expect(pinned.chipInsideThread).toBe(true);
  await page.locator("#barta-symbol-toggle").click();
  await expect(page.locator("#barta-symbol-body")).toBeVisible();
  const boardHeight = (await page.locator('[class*="wChat"]').boundingBox())!.height;
  expect(boardHeight).toBeCloseTo(actual!.height, 0);
  await page.locator("#barta-symbol-toggle").click();
  await expect(page.locator("#barta-question")).toBeVisible();
  expect(actual!.x).toBeCloseTo(expected!.x, 0);
  const actualHeading = await page.locator('[class*="wWelcome"] h2').evaluate(el => {
    const style = getComputedStyle(el);
    return { size: style.fontSize, weight: style.fontWeight };
  });
  expect(actualHeading).toEqual(expectedHeading);
  await reference.close();
});

test("night settings change the actual mode, retain a draft and persist after reload", async ({ page }) => {
  await page.goto("/ask");
  const input = page.locator('#barta-question');
  await expect(input).toBeEditable();
  await input.fill("Keep my question");
  const settings = page.locator('[data-barta-settings]');
  await settings.click();
  const night = page.getByRole('switch', { name: /রাতের শান্ত মোড/ });
  await night.click();
  await expect(night).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-barta-night', 'on');
  await page.keyboard.press('Escape');
  await expect(input).toHaveValue("Keep my question");
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-barta-night', 'on');
});

test("picture controls remain keyboard reachable with 200% text at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/ask');
  await page.locator('#barta-symbol-toggle').click();
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  const board = page.locator('#barta-symbol-body');
  const picture = board.locator('[data-aac="tiles"] button').first();
  await picture.press('Enter');
  await expect(picture).toHaveAttribute('aria-pressed', 'true');
  const insert = board.getByRole('button', { name: 'আমার প্রশ্নে যোগ করুন' });
  await insert.focus();
  await insert.press('Enter');
  await expect(page.locator('#barta-question')).toBeFocused();
  await expect(page.locator('#barta-question')).not.toHaveValue('');
  const header = page.locator('[class*="wHead"]');
  expect(await header.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
  const thread = await page.locator('[class*="wThread"]').boundingBox();
  expect(thread!.height).toBeGreaterThan(0);
  await page.locator('[data-barta-settings]').press("Enter");
  await expect(page.getByRole("dialog", { name: "মেনু" })).toBeVisible();
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(321);
});

test("welcome and picture board have no serious or critical axe findings", async ({ page }) => {
  await page.goto('/ask');
  await expect(page.locator('[data-barta-settings]')).toHaveAttribute("data-ready", "true");
  for (const board of [false, true]) {
    if (board) await page.locator('#barta-symbol-toggle').click();
    const result = await new AxeBuilder({ page }).include('#barta-main').analyze();
    expect(result.violations.filter(item => item.impact === 'serious' || item.impact === 'critical')).toEqual([]);
  }
});

test("section navigation transfers keyboard focus and retains the question", async ({ page }) => {
  await page.goto('/ask');
  const input = page.locator('#barta-question');
  await expect(input).toBeEditable();
  await input.fill('Retain this draft');
  await page.locator('[data-barta-settings]').press('Enter');
  await page.getByRole('button', { name: 'সংরক্ষিত কথোপকথন' }).press('Enter');
  await expect(page.locator('#barta-tab-history')).toBeFocused();
  await page.locator('#barta-tab-chat').press('Enter');
  await expect(input).toHaveValue('Retain this draft');
  await page.getByRole('button', { name: 'আরও প্রশ্ন দেখুন' }).press('Enter');
  await page.getByRole('button', { name: 'সব ৫৮টি বিষয়' }).press('Enter');
  await expect(page.locator('#barta-tab-topics')).toBeFocused();
});

test("all three themes and independent contrast preserve an editable draft", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ask');
  const input = page.locator('#barta-question');
  await expect(input).toBeEditable();
  await input.fill('পছন্দ বদলালেও এই প্রশ্ন থাকবে');
  for (const [theme, name] of [['quiet-garden', 'Quiet Garden'], ['original-rose', 'Original Rose'], ['morning-mist', 'Morning Mist']]) {
    await page.getByRole('button', { name: /সহজে ব্যবহার/ }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('radio', { name: new RegExp(name) }).check();
    await dialog.locator('input[value="more"]').check();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(page.locator('html')).toHaveAttribute('data-contrast', 'more');
    await dialog.getByRole('button', { name: 'বন্ধ করুন' }).click();
    await expect(input).toHaveValue('পছন্দ বদলালেও এই প্রশ্ন থাকবে');
    await expect(input).toBeEditable();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  }
});
