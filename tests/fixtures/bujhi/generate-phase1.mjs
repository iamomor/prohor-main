/** Synthetic technical fixtures only. Run with `node tests/fixtures/bujhi/generate-phase1.mjs`. */
import { chromium } from "playwright";
import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

const output = join(process.cwd(), "tests", "fixtures", "bujhi", "phase1");
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const fixtures = await page.evaluate(() => {
    const encode = (canvas) => canvas.toDataURL("image/png").split(",")[1];
    const report = (lines, { width = 1200, height = 1600, background = "#ffffff", ink = "#101010", filter = "none", cropped = false } = {}) => {
      const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
      const context = canvas.getContext("2d"); context.fillStyle = background; context.fillRect(0, 0, width, height);
      context.fillStyle = ink; context.font = `${Math.max(20, Math.round(width / 25))}px Arial, sans-serif`;
      const heading = cropped ? -20 : 105;
      for (const [index, line] of lines.entries()) context.fillText(line, 65, heading + index * Math.max(70, Math.round(height / 14)));
      if (filter === "none") return encode(canvas);
      const result = document.createElement("canvas"); result.width = width; result.height = height;
      const outputContext = result.getContext("2d"); outputContext.filter = filter; outputContext.drawImage(canvas, 0, 0);
      return encode(result);
    };
    const english = ["SYNTHETIC REPORT - DEMO ONLY", "Fictional Patient", "Hemoglobin 11.2 g/dL", "Beta-hCG 2,745.39 mIU/mL"];
    const bangla = ["SYNTHETIC DEMO ONLY", "কাল্পনিক রোগীর নমুনা", "হিমোগ্লোবিন ১১.২ g/dL", "তারিখ ২০২৬-১১-১৬"];
    const results = {
      "clean-english.png": report(english),
      "low-resolution.png": report(english, { width: 320, height: 440 }),
      "blurry.png": report(english, { filter: "blur(5px)" }),
      "dark.png": report(english, { background: "#252525", ink: "#444444" }),
      "overexposed.png": report(english, { background: "#ffffff", ink: "#f4f4f4" }),
      "low-contrast.png": report(english, { background: "#dddddd", ink: "#c4c4c4" }),
      "partially-cropped.png": report(english, { cropped: true }),
      "bangla.png": report(bangla),
      "mixed-language.png": report([bangla[0], bangla[1], english[2], english[3]]),
    };
    const rotated = document.createElement("canvas"); rotated.width = 1600; rotated.height = 1200;
    const ctx = rotated.getContext("2d"); const source = document.createElement("canvas"); source.width = 1200; source.height = 1600;
    const sourceContext = source.getContext("2d"); sourceContext.fillStyle = "white"; sourceContext.fillRect(0, 0, 1200, 1600);
    sourceContext.fillStyle = "black"; sourceContext.font = "48px Arial"; english.forEach((line, i) => sourceContext.fillText(line, 65, 105 + i * 115));
    ctx.translate(1600, 0); ctx.rotate(Math.PI / 2); ctx.drawImage(source, 0, 0);
    results["rotated.png"] = encode(rotated);
    return results;
  });
  for (const [name, base64] of Object.entries(fixtures)) await writeFile(join(output, name), Buffer.from(base64, "base64"));
  await writeFile(join(output, "corrupted.png"), Buffer.from("synthetic invalid PNG data"));
  await writeFile(join(output, "unsupported.txt"), "Synthetic unsupported file fixture.\n");
} finally { await browser.close(); }
