import { expect, test } from "@playwright/test";

function twoPageReport() {
  const content = (page: number) => `BT /F1 18 Tf 50 700 Td (Synthetic page ${page}: Hemoglobin ${page === 1 ? "10.5" : "105"} g/dL) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>",
    ...[6, 7].map(stream => `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents ${stream} 0 R >>`),
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ...[1, 2].map(page => `<< /Length ${Buffer.byteLength(content(page))} >>\nstream\n${content(page)}\nendstream`),
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  pdf += offsets.slice(1).map(offset => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  return Buffer.from(pdf + `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
}

test("authenticated PDF review links errors and preserves page two and draft", async ({ page }) => {
  test.skip(!process.env.PROHOR_AUTH_EMAIL || !process.env.PROHOR_AUTH_PASSWORD, "Requires the authorized test account and configured local auth.");
  test.setTimeout(120_000);
  page.setDefaultTimeout(15_000);
  let saves = 0;
  await page.route("**/api/reports/reviews", route => { saves++; return route.abort(); });
  await page.goto("/app/bujhi#report-review", { waitUntil: "domcontentloaded" });
  await page.locator('input[type="email"]').fill(process.env.PROHOR_AUTH_EMAIL!);
  await page.locator('input[type="password"]').fill(process.env.PROHOR_AUTH_PASSWORD!);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(url => url.pathname !== "/sign-in", { waitUntil: "domcontentloaded" });
  await page.goto("/app/bujhi#report-review", { waitUntil: "domcontentloaded" });
  await page.locator('input[accept*="pdf"]').setInputFiles({ name: "synthetic-two-page.pdf", mimeType: "application/pdf", buffer: twoPageReport() });
  const value = page.getByLabel(/Hemoglobin value from report|রিপোর্টে লেখা হিমোগ্লোবিনের মান/, { exact: true });
  const unit = page.getByLabel(/Printed unit|রিপোর্টে লেখা একক/, { exact: true });
  await page.getByRole("button", { name: /Continue to save|মিলেছে, পরের ধাপ/ }).click();
  await expect(value).toHaveAttribute("aria-invalid", "true");
  await expect(unit).toHaveAttribute("aria-invalid", "true");
  await expect(value).toHaveAttribute("aria-describedby", "account-report-feedback");
  await expect(value).toBeFocused();
  await value.fill("10.5");
  await unit.fill("g/dL");
  await expect(value).not.toHaveAttribute("aria-invalid", "true");
  await page.setViewportSize({ width: 1366, height: 900 });
  const enlarge = page.getByRole("button", { name: /Enlarge report|রিপোর্ট বড় করে দেখুন/ });
  await enlarge.click();
  const viewer = page.getByRole("dialog", { name: /Report source|মূল রিপোর্ট/ });
  await viewer.getByRole("button", { name: /Next page|পরের পাতা/, exact: true }).click();
  await expect(viewer.getByText("2 / 2", { exact: true })).toBeVisible();
  await expect(viewer.getByText("Synthetic page 2: Hemoglobin 105 g/dL", { exact: true })).toBeVisible();
  await expect(viewer.locator("canvas")).toBeVisible();
  await viewer.getByRole("button", { name: /Zoom in|বড় করুন/, exact: true }).click();
  // Fit page is distinct from Fit width, zoom steps stop at 400% of fit,
  // and Reset returns to fit width.
  const fitPage = viewer.getByRole("button", { name: /Fit page|পুরো পৃষ্ঠা/, exact: true });
  await fitPage.click();
  await expect(fitPage).toBeDisabled();
  await expect(viewer.getByText(/% · (Fit page|পুরো পৃষ্ঠা)/)).toBeVisible();
  await viewer.getByRole("button", { name: /Fit width|প্রস্থ অনুযায়ী/, exact: true }).click();
  await expect(viewer.getByText(/100%|১০০%/)).toBeVisible();
  const zoomIn = viewer.getByRole("button", { name: /Zoom in|বড় করুন/, exact: true });
  for (let step = 0; step < 14 && await zoomIn.isEnabled(); step++) await zoomIn.click();
  await expect(zoomIn).toBeDisabled();
  await expect(viewer.getByText(/400%|৪০০%/)).toBeVisible();
  await viewer.getByRole("button", { name: /Reset|আগের অবস্থায়/, exact: true }).click();
  await expect(viewer.getByText(/100%|১০০%/)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 1200 });
  // Narrow screens stack the text under the source instead of hiding it
  // behind the Read-as-text toggle.
  await expect(viewer.getByText("Synthetic page 2: Hemoglobin 105 g/dL", { exact: true })).toBeVisible();
  const region = viewer.getByRole("region", { name: /Scrollable report source|স্ক্রল করা যায় এমন মূল রিপোর্ট/ });
  await expect.poll(() => region.evaluate(element => {
    const canvas = element.querySelector("canvas")!;
    return Math.abs(canvas.getBoundingClientRect().height - Math.min(element.clientHeight, canvas.parentElement!.getBoundingClientRect().height));
  })).toBeLessThan(1);
  await page.setViewportSize({ width: 320, height: 900 });
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  expect(await viewer.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  await viewer.getByRole("button", { name: /Read as text|লেখা হিসেবে পড়ুন/ }).click();
  await expect(viewer.getByText("Synthetic page 2: Hemoglobin 105 g/dL", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(enlarge).toBeFocused();
  await expect(value).toHaveValue("10.5");
  await enlarge.click();
  await expect(viewer.getByText("2 / 2", { exact: true })).toBeVisible();
  expect(saves).toBe(0);
});
