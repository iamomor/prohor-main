import { expect, test } from "@playwright/test";

// সতর্কতার লক্ষণ redesign (approved v3 prototype): 4 chapters, burgundy 999,
// every pre-existing feature reachable, shell-correct links, no overflow.
test.describe.configure({ timeout: 90_000 });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "prohor-access-preferences-v1",
      JSON.stringify({ _schemaVersion: 4, language: "bn" }),
    );
  });
});

test("hub chapters hold every feature and keyboard moves between them", async ({ page }) => {
  await page.goto("/safety");
  await expect(page.getByRole("heading", { name: "আপনার সুবিধামতো সহায়তা।" })).toBeVisible();

  // Chapter 1: 999 / 16263 / contact / Poth
  await expect(page.getByRole("link", { name: "৯৯৯-এ কল করুন (জরুরি)" })).toHaveAttribute("href", "tel:999");
  await expect(page.getByRole("link", { name: "১৬২৬৩-এ কল করুন (স্বাস্থ্য বাতায়ন)" })).toHaveAttribute("href", "tel:16263");
  await expect(page.getByRole("heading", { name: "আপনার জরুরি যোগাযোগ" })).toBeVisible();
  await expect(page.getByRole("link", { name: "পথ-এ কাছের সেবাকেন্দ্র খুঁজুন" })).toHaveAttribute("href", "/poth");

  // Keyboard: focus first tab, arrow to chapter 2
  const tab1 = page.getByRole("tab", { name: /এখনই সাহায্য/ });
  await tab1.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: /সরাসরি সেবা/ })).toBeFocused();
  await expect(page.getByRole("heading", { name: "জরুরি ও স্বাস্থ্য সহায়তা" })).toBeVisible();
  await expect(page.getByRole("link", { name: "জাতীয় জরুরি সেবায় ৯৯৯ নম্বরে কল করুন" })).toHaveAttribute("href", "tel:999");
  await expect(page.getByRole("link", { name: "স্বাস্থ্য বাতায়নে ১৬২৬৩ নম্বরে কল করুন" })).toHaveAttribute("href", "tel:16263");
  await expect(page.getByText("সরকারি তালিকা ১৮ নভেম্বর ২০২৬ তারিখে দেখা হয়েছে।")).toBeVisible();

  // Chapter 3: message / information / first 24 hours stay in public shell
  await page.getByRole("tab", { name: /কী সহায়ক হবে/ }).click();
  await expect(page.getByRole("link", { name: /বার্তা তৈরি করুন/ })).toHaveAttribute("href", "/sign-in?next=/app/care/new");
  await expect(page.getByRole("link", { name: /নিরাপত্তার তথ্য দেখুন/ })).toHaveAttribute("href", "/safety/information");
  await expect(page.getByRole("link", { name: /প্রথম ২৪ ঘণ্টা/ })).toHaveAttribute("href", "/safety/first-24-hours");

  // Chapter 4: communication ways + feature status + offline note
  await page.getByRole("tab", { name: /যোগাযোগের উপায়/ }).click();
  await expect(page.getByText("যোগাযোগের সহায়ক টুল", { exact: true })).toBeVisible();
  await expect(page.getByRole("tabpanel").getByText("ব্রেইল লেখা ও পড়া", { exact: true })).toBeVisible();
  // The tools themselves live on the accessibility page; this chapter links there.
  await expect(page.getByRole("link", { name: "সহজে ব্যবহার পাতায় এই টুলগুলো খুলুন" })).toHaveAttribute("href", "/accessibility");
  await expect(page.getByRole("heading", { name: "এই অংশে কী কী করা যায়" })).toBeVisible();
});

test("one tap anywhere on 999/16263 starts the tel: call flow, no in-app step", async ({ page }) => {
  await page.goto("/safety");
  // Intercept in capture phase: record the tel: href a real tap would hand to
  // the phone dialer, without actually dialling from the test browser.
  await page.evaluate(() => {
    const w = window as unknown as { __telTaps: string[] };
    w.__telTaps = [];
    document.addEventListener("click", event => {
      const anchor = (event.target as HTMLElement).closest?.('a[href^="tel:"]');
      if (anchor) { event.preventDefault(); w.__telTaps.push(anchor.getAttribute("href") ?? ""); }
    }, true);
  });
  const tapEverywhere = async (name: string) => {
    const link = page.getByRole("link", { name });
    const box = await link.boundingBox();
    expect(box, name).not.toBeNull();
    // corners + centre: the whole button surface must activate the link
    for (const [fx, fy] of [[0.02, 0.1], [0.98, 0.1], [0.5, 0.5], [0.02, 0.9], [0.98, 0.9]]) {
      await link.click({ position: { x: box!.width * fx, y: box!.height * fy } });
    }
  };
  await tapEverywhere("৯৯৯-এ কল করুন (জরুরি)");
  await tapEverywhere("১৬২৬৩-এ কল করুন (স্বাস্থ্য বাতায়ন)");
  // Chapter 2 service call buttons behave the same
  await page.getByRole("tab", { name: /সরাসরি সেবা/ }).click();
  await page.getByRole("link", { name: "জাতীয় জরুরি সেবায় ৯৯৯ নম্বরে কল করুন" }).click();
  await page.getByRole("link", { name: "স্বাস্থ্য বাতায়নে ১৬২৬৩ নম্বরে কল করুন" }).click();
  const taps = await page.evaluate(() => (window as unknown as { __telTaps: string[] }).__telTaps);
  expect(taps).toEqual([
    "tel:999", "tel:999", "tel:999", "tel:999", "tel:999",
    "tel:16263", "tel:16263", "tel:16263", "tel:16263", "tel:16263",
    "tel:999", "tel:16263",
  ]);
});

test("information list and pregnancy detail keep every action", async ({ page }) => {
  await page.goto("/safety/information");
  await expect(page.getByRole("heading", { name: "বিষয় অনুযায়ী দেখুন" })).toBeVisible();
  for (const name of ["গর্ভাবস্থা", "প্রসব ও সন্তান জন্ম", "প্রসবের পর", "গর্ভকাল ও প্রসব-পরবর্তী মানসিক সুস্থতা"]) {
    await expect(page.getByRole("heading", { name })).toBeVisible();
  }
  await page.getByRole("link", { name: /গর্ভাবস্থা/ }).first().click();
  await expect(page).toHaveURL(/\/safety\/information\/pregnancy$/);
  await expect(page.getByRole("link", { name: "এখনই ৯৯৯-এ কল করুন" })).toHaveAttribute("href", "tel:999");
  await expect(page.getByRole("link", { name: "কোনো মানুষের সাহায্য চান (সাইন ইন লাগবে)" })).toHaveAttribute("href", "/sign-in?next=/app/care/new");
  await expect(page.getByRole("heading", { name: "ডব্লিউএইচও নির্দেশিকার সতর্কতার লক্ষণ" })).toBeVisible();
});

test("no horizontal overflow at largest settings, desktop and mobile", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "prohor-access-preferences-v1",
      JSON.stringify({ _schemaVersion: 4, language: "bn", textScale: "extra-large", layoutDensity: "spacious", largeControls: true }),
    );
  });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["/safety", "/safety/information", "/safety/information/pregnancy"]) {
      await page.goto(path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${path} @${width}`).toBeLessThanOrEqual(0);
    }
    // every chapter too
    await page.goto("/safety");
    for (const name of [/সরাসরি সেবা/, /কী সহায়ক হবে/, /যোগাযোগের উপায়/]) {
      await page.getByRole("tab", { name }).click();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `chapter ${name} @${width}`).toBeLessThanOrEqual(0);
    }
  }
});
