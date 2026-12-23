import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("prohor-access-preferences-v1")) {
      localStorage.setItem(
        "prohor-access-preferences-v1",
        JSON.stringify({ _schemaVersion: 3, language: "en" }),
      );
    }
  });
});

const iconCases = [
  { category: "Symptoms", label: "Pain", symbol: "pain" },
  { category: "Symptoms", label: "Fever", symbol: "fever" },
  { category: "Symptoms", label: "Bleeding", symbol: "bleeding" },
  { category: "Symptoms", label: "Nausea", symbol: "nausea" },
  { category: "Symptoms", label: "Dizziness", symbol: "dizziness" },
  { category: "Symptoms", label: "Weakness", symbol: "weakness" },
  { category: "Body areas", label: "Abdomen", symbol: "abdomen" },
  { category: "Body areas", label: "Head", symbol: "head" },
  { category: "Body areas", label: "Back", symbol: "back" },
  { category: "Body areas", label: "Feet / Legs", symbol: "legs" },
  { category: "Body areas", label: "Chest", symbol: "chest" },
  { category: "Body areas", label: "Lower pelvis", symbol: "pelvis" },
  { category: "Feelings", label: "Anxious / Scared", symbol: "anxious" },
  { category: "Feelings", label: "Uncomfortable", symbol: "uncomfortable" },
  { category: "Feelings", label: "Urgent concern", symbol: "urgent" },
  { category: "Requests", label: "Help please", symbol: "help" },
  { category: "Requests", label: "See doctor / midwife", symbol: "doctor" },
  { category: "Requests", label: "Need water", symbol: "water" },
  { category: "Requests", label: "Need to rest", symbol: "rest" },
  { category: "Requests", label: "Have a question", symbol: "question" },
  { category: "Requests", label: "Call family", symbol: "call_family" },
  { category: "Talking with me", label: "Please wait", symbol: "wait" },
  { category: "Talking with me", label: "Say it again", symbol: "repeat" },
  { category: "Talking with me", label: "Speak slowly", symbol: "slow" },
  { category: "Talking with me", label: "Write it down", symbol: "write" },
  { category: "Talking with me", label: "Show me", symbol: "show" },
  { category: "Talking with me", label: "Explain please", symbol: "explain" },
];

const extraCommunicationIcons = [
  { label: "I don't understand", symbol: "dont_understand" },
  { label: "I understand", symbol: "understand" },
  { label: "Stop for a moment", symbol: "stop" },
  { label: "I answer by typing", symbol: "type" },
  { label: "Talk in private", symbol: "private" },
  { label: "Sign interpreter", symbol: "sign_interpreter" },
];

test("Barta maps all supplied icons to their existing communication choices", async ({ page }) => {
  test.setTimeout(90_000); // dozens of tiles, each clicked and asserted
  await page.goto("/ask");
  await page.locator("#barta-symbol-toggle").click();

  let activeCategory = "";
  for (const item of iconCases) {
    if (item.category !== activeCategory) {
      await page.getByRole("tab", { name: item.category, exact: true }).click();
      activeCategory = item.category;
    }

    const tile = page.locator('[data-aac="tiles"]').getByRole("button", {
      name: new RegExp(item.label, "i"),
    });
    await expect(tile.locator(`svg use[href="#barta-icon-${item.symbol}"]`)).toHaveCount(1);
    await tile.scrollIntoViewIfNeeded();
    await tile.click();
    await expect(tile).toHaveAttribute("aria-pressed", "true");
  }

  await page.locator('[data-aac="tiles"]').getByRole("button", { name: "Show 6 more" }).click();
  for (const item of extraCommunicationIcons) {
    const tile = page.locator('[data-aac="tiles"]').getByRole("button", {
      name: new RegExp(item.label, "i"),
    });
    await expect(tile.locator(`svg use[href="#barta-icon-${item.symbol}"]`)).toHaveCount(1);
    await tile.scrollIntoViewIfNeeded();
    await tile.click();
    await expect(tile).toHaveAttribute("aria-pressed", "true");
  }

  const explainTile = page.locator('[data-aac="tiles"]').getByRole("button", {
    name: /Explain please/i,
  });
  const colors: string[] = [];
  for (const [label, value] of [
    ["Quiet Garden", "quiet-garden"],
    ["Original Rose", "original-rose"],
    ["Morning Mist", "morning-mist"],
  ]) {
    await page.getByRole("button", { name: /সহজে ব্যবহার/ }).click();
    const dialog = page.getByRole("dialog", { name: /সহজে ব্যবহার/ });
    await dialog.getByRole("radio", { name: new RegExp(label, "i") }).check();
    await expect(page.locator("html")).toHaveAttribute("data-theme", value);
    await page.keyboard.press("Escape");

    await expect(explainTile).toHaveAttribute("aria-pressed", "true");
    const colorsForIcon = await page.locator('use[href="#barta-icon-explain"]').evaluate(
      element => {
        const svg = element.closest("svg");
        const container = svg?.parentElement;
        return {
          icon: svg ? getComputedStyle(svg).color : "",
          container: container ? getComputedStyle(container).color : "",
        };
      },
    );
    expect(colorsForIcon.icon).toBe(colorsForIcon.container);
    colors.push(colorsForIcon.icon);
  }
  expect(new Set(colors).size).toBe(3);
});

test("Barta picture icons remain keyboard-operable at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto("/ask");

  for (const theme of ["quiet-garden", "original-rose", "morning-mist"]) {
    for (const highContrast of [false, true]) {
      await page.evaluate(({ themeValue, contrast }) => {
        localStorage.setItem(
          "prohor-access-preferences-v1",
          JSON.stringify({
            _schemaVersion: 3,
            language: "en",
            theme: themeValue,
            highContrast: contrast,
          }),
        );
      }, { themeValue: theme, contrast: highContrast });
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.locator("html")).toHaveAttribute(
        "data-contrast",
        highContrast ? "more" : "standard",
      );

      const opener = page.locator("#barta-symbol-toggle");
      await expect(opener).toBeEnabled();
      await opener.focus();
      await page.keyboard.press("Enter");

      const painTile = page.locator('[data-aac="tiles"]').getByRole("button", {
        name: /Pain/i,
      });
      await expect(painTile).toBeVisible();
      await painTile.focus();
      await page.keyboard.press("Space");
      await expect(painTile).toHaveAttribute("aria-pressed", "true");
      await expect(painTile.locator('svg use[href="#barta-icon-pain"]')).toHaveCount(1);
      const colorsForIcon = await page.locator('use[href="#barta-icon-pain"]').evaluate(
        element => {
          const svg = element.closest("svg");
          const container = svg?.parentElement;
          return {
            icon: svg ? getComputedStyle(svg).color : "",
            container: container ? getComputedStyle(container).color : "",
          };
        },
      );
      expect(colorsForIcon.icon).toBe(colorsForIcon.container);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    }
  }
});
