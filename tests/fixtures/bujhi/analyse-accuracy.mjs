import fs from "node:fs";
const baseline = JSON.parse(fs.readFileSync(process.argv[2] ?? "tmp/bujhi-explainer-after.json", "utf8"));
const reportPath = process.argv[3] ?? "docs/bujhi/23-extraction-failure-analysis.tsv";
const cases = new Map(JSON.parse(fs.readFileSync("docs/bujhi/research/PROHOR_Bujhi_BD_Codex/cases.json", "utf8")).map(row => [row.id, row]));
const normalize = value => String(value ?? "").normalize("NFKC").trim().replace(/[০-৯]/gu, char => String(char.charCodeAt(0) - 0x09e6)).toLowerCase().replace(/\s+/gu, " ");
const label = value => {
  const name = normalize(value).replace(/[\s.:]/g, "");
  return ({ haemoglobin: "hb", hemoglobin: "hb", hgb: "hb", "hb%": "hb", hematocrit: "pcv", haematocrit: "pcv", hct: "pcv", platelets: "plt", platelet: "plt", plateletcount: "plt", tlc: "wbc", bloodpressure: "bp" })[name] ?? name;
};
const counts = {};
const failures = [];
function record(family, category) {
  counts[family] ??= {};
  counts[family][category] = (counts[family][category] ?? 0) + 1;
}
for (const fixture of baseline.predictions) {
  const expected = cases.get(fixture.file.match(/^BD\d\d/)?.[0]);
  if (!expected) continue;
  const actual = (fixture.pages ?? []).flatMap(page => page.fields.map(field => ({ ...field, method: page.method })));
  const used = new Set();
  for (const [i, field] of expected.fields.entries()) {
    const index = actual.findIndex((candidate, j) => !used.has(j) && label(candidate.label) === label(field.label));
    const got = actual[index];
    const categories = [];
    if (!got) {
      categories.push("missing measurement");
      if (/USG|Kit observation/.test(expected.family)) categories.push("unsupported report structure");
    } else {
      used.add(index);
      if (normalize(got.value) !== normalize(field.value)) categories.push(/^[-+]?\d/.test(normalize(field.value)) ? "incorrect numeric value" : "incorrect qualitative value");
      if (normalize(got.unit) !== normalize(field.unit)) categories.push("incorrect unit");
      if (normalize(got.referenceRange) !== normalize(field.printed_interval)) categories.push("incorrect reference interval");
      const page = fixture.file === "BD17_two_pages.pdf" && i >= 3 ? 2 : 1;
      if (got.sourceLocation?.page !== page) categories.push("incorrect page association");
    }
    if (!categories.length) continue;
    if (fixture.pages?.some(page => page.method === "image-reader")) categories.push("OCR-associated failure");
    for (const category of categories) record(expected.family, category);
    failures.push({ fixture: fixture.file, family: expected.family, slot: i + 1, label: field.label, expected_value: field.value, actual_value: got?.value ?? "", expected_unit: field.unit, actual_unit: got?.unit ?? "", categories: categories.join("; ") });
  }
  for (const [i, field] of actual.entries()) if (!used.has(i)) {
    record(expected.family, "extra or incorrect identification");
    failures.push({ fixture: fixture.file, family: expected.family, slot: "extra", label: field.label, expected_value: "", actual_value: field.value, expected_unit: "", actual_unit: field.unit, categories: "extra or incorrect identification" });
  }
}
const keys = Object.keys(failures[0]);
fs.writeFileSync(reportPath, [keys.join("\t"), ...failures.map(row => keys.map(key => String(row[key]).replace(/[\r\n\t]/g, " ")).join("\t"))].join("\n") + "\n");
console.log(JSON.stringify({ nonExactSlots: failures.filter(row => row.slot !== "extra").length, extra: failures.filter(row => row.slot === "extra").length, counts }));
