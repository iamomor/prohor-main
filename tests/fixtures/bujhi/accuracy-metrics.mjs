import fs from "node:fs";
const clean = value => String(value ?? "").normalize("NFKC").trim().replace(/[০-৯]/gu, d => String(d.charCodeAt(0) - 0x09e6)).toLowerCase().replace(/\s+/g, " ");
const code = value => {
  const key = clean(value).replace(/[\s.:]/g, "");
  return ({haemoglobin:"hb",hemoglobin:"hb",hgb:"hb","hb%":"hb",hematocrit:"pcv",haematocrit:"pcv",hct:"pcv",platelets:"plt",platelet:"plt",plateletcount:"plt",tlc:"wbc",bloodpressure:"bp"})[key] ?? key;
};
function metrics(predictionsPath, casesPath) {
  const predictions = JSON.parse(fs.readFileSync(predictionsPath, "utf8")).predictions;
  const records = new Map(JSON.parse(fs.readFileSync(casesPath, "utf8")).map(record => [record.id, record]));
  const total = { reports:0, completeReports:0, numericExpected:0, numericCorrect:0, qualitativeExpected:0, qualitativeCorrect:0, otherLiteralExpected:0, otherLiteralCorrect:0, unavailableExpected:0, unavailablePreserved:0, extra:0, incorrectAssertedValues:0 };
  for (const fixture of predictions) {
    const record = records.get(fixture.file.match(/^BD\d\d/)?.[0]);
    if (!record) continue;
    total.reports++;
    const actual = (fixture.pages ?? []).flatMap(page => page.fields);
    const used = new Set();
    let complete = true;
    for (const field of record.fields) {
      const index = actual.findIndex((candidate, n) => !used.has(n) && code(candidate.label) === code(field.label));
      const candidate = actual[index];
      if (candidate) used.add(index);
      const same = candidate && clean(candidate.value) === clean(field.value);
      const numeric = /^[-+]?\d+(?:\.\d+)?$/.test(clean(field.value));
      const qualitative = !numeric && /^(?:nil|trace|negative|positive|reactive|non-reactive|clear|cloudy|straw|[+]+)$/i.test(clean(field.value));
      const kind = numeric ? "numeric" : qualitative ? "qualitative" : "otherLiteral";
      total[kind + "Expected"]++;
      if (same) total[kind + "Correct"]++;
      if (/^(?:not collected|pending|unreadable|not entered|not assessed|not seen|not visualized|not available)$/i.test(clean(field.value))) {
        total.unavailableExpected++;
        if (same && !/^\d/.test(clean(candidate.value))) total.unavailablePreserved++;
      }
      if (candidate && !same && candidate.value.trim()) total.incorrectAssertedValues++;
      if (!same || clean(candidate.unit) !== clean(field.unit) || clean(candidate.referenceRange) !== clean(field.printed_interval)) complete = false;
    }
    const extra = actual.length - used.size;
    total.extra += extra;
    if (complete && !extra) total.completeReports++;
  }
  return total;
}
const original = "docs/bujhi/research/PROHOR_Bujhi_BD_Codex/cases.json";
const results = {
  baseline: metrics("tmp/bujhi-explainer-after.json", original),
  development: metrics("tmp/accuracy-development.json", original),
  evaluation: metrics("tmp/accuracy-evaluation.json", "tests/fixtures/bujhi/accuracy-evaluation/cases.json"),
};
fs.writeFileSync("tmp/accuracy-metrics.json", JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
