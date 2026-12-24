import fs from "node:fs";
import path from "node:path";
// These literal document strings are separate from the hand-transcribed expected JSON.
// Fictional printed intervals test association only. They have no clinical approval.
const documents = [
  ["BD80", "CBC", ["Hb|12.37|g/dL|11-15", "MCV|87.25|fL|80-100", "Platelet|214|10^9/L|150-400"]],
  ["BD81", "Thyroid", ["TSH|2.17|mIU/L|0.4-4.0", "FT4|1.23|ng/dL|0.8-1.8"]],
  ["BD82", "Urine RE", ["Nitrite|Negative||Negative", "Albumin|Trace||Nil", "Pus cells|3-5|/HPF|"]],
  ["BD83", "Vitals", ["BP|118/76|mmHg|", "Pulse|84|bpm|"]],
  ["BD84", "LFT", ["ALT|23.6|IU/L|5-35", "AST|19.4|IU/L|5-35", "Bilirubin|0.72|mg/dL|0.2-1.2"]],
  ["BD85", "RFT", ["Creatinine|0.73|mg/dL|0.5-1.0", "Urea|24.6|mg/dL|15-40", "Sodium|138|mmol/L|135-145"]],
];
const root = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1"));
fs.mkdirSync(path.join(root, "reports"), { recursive: true });
const escape = text => text.replace(/[()\\]/g, "\\$&");
function pdf(title, rows, reverse) {
  const positions = reverse ? [32, 462, 347, 212] : [32, 212, 347, 462];
  const text = (value, x, y) => `BT /F1 11 Tf ${x} ${y} Td (${escape(value)}) Tj ET`;
  const commands = [text("FICTIONAL EVALUATION DOCUMENT", 32, 750), text(title, 32, 720), text("Collected 17/12/2026", 32, 695)];
  for (const [i, cell] of ["Parameter", "Result", "Unit", "Printed range"].entries()) commands.push(text(cell, positions[i], 665));
  rows.forEach((row, n) => row.split("|").forEach((cell, i) => { if (cell) commands.push(text(cell, positions[i], 635 - n * 26)); }));
  const stream = commands.join("\n");
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`];
  let output = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, i) => { offsets.push(Buffer.byteLength(output)); output += `${i + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = Buffer.byteLength(output);
  output += `xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(n => `${String(n).padStart(10, "0")} 00000 n `).join("\n")}\ntrailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n${xref}\n%%EOF`;
  return output;
}
for (const [id, title, rows] of documents) {
  fs.writeFileSync(path.join(root, "reports", `${id}.pdf`), pdf(title, rows, false));
  fs.writeFileSync(path.join(root, "reports", `${id}_alt.pdf`), pdf(title, rows, true));
}
