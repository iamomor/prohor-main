import assert from "node:assert/strict";
import test from "node:test";
import { chromium, expect } from "@playwright/test";

test("Poth v2 keeps the schematic and opens the optional MapTiler view by keyboard", async () => {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    await page.route("**/map-config", route => route.fulfill({ json: { apiKey: "" } }));
    await page.goto("http://localhost:8125/#find");
    const mapButton = page.getByRole("button", { name: "মানচিত্র", exact: true });
    const listButton = page.getByRole("button", { name: "তালিকা", exact: true });
    await expect(page.locator("#pins button")).toHaveCount(9);
    await expect(page.locator("#findH")).toHaveCSS("font-family", /Tiro Bangla/);
    await expect(page.locator("body")).toHaveCSS("font-family", /Noto Sans Bengali/);
    await mapButton.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#mapNote")).toContainText("লোড হয়নি");
    await expect(page.locator("#pins button").first()).toBeVisible();

    await page.unroute("**/map-config");
    await page.route("**/map-config", route => route.fulfill({ json: { apiKey: "test-key" } }));
    await page.route("https://cdn.maptiler.com/**/maptiler-sdk.min.mjs", route => route.fulfill({
      contentType: "text/javascript",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: `
        export const config = {};
        export const MapStyle = { STREETS: "streets" };
        export class Map {
          constructor({ container }) { this.container = container; }
          once(event, callback) { if (event === "load") queueMicrotask(callback); }
          zoomIn() { this.container.dataset.zoom = "in"; }
          remove() { delete this.container.dataset.zoom; }
        }
      `,
    }));
    await page.keyboard.press("Enter");
    await expect(page.locator("#liveMap")).toBeVisible();
    await expect(page.locator("#pins button").first()).toBeHidden();
    const zoom = page.getByRole("button", { name: "জুম বাড়ান" });
    await zoom.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#liveMap")).toHaveAttribute("data-zoom", "in");
    await listButton.click();
    await expect(page.locator("#pins button").first()).toBeVisible();

    await page.setViewportSize({ width: 320, height: 800 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  } finally {
    await browser.close();
  }
});
