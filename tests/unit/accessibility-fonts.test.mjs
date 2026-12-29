// The typeface choice must visibly change Bangla AND Latin text everywhere.
// Regression guard for the bug where --pro-font-* referenced undefined
// variables (--font-manrope / --font-google-sans), making every option fall
// back to the same inherited font.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const tokens = fs.readFileSync(
  new URL("../../src/styles/prohor-tokens.css", import.meta.url),
  "utf8",
);
const globals = fs.readFileSync(
  new URL("../../src/app/globals.css", import.meta.url),
  "utf8",
);

function block(selectorPattern) {
  const match = tokens.match(selectorPattern);
  assert.ok(match, `missing block ${selectorPattern}`);
  return match[1];
}

const PRESETS = {
  default: /:root\[data-font="default"\]\s*\{([^}]*)\}/,
  rubik: /:root\[data-font="rubik"\]\s*\{([^}]*)\}/,
  "noto-serif": /:root\[data-font="noto-serif"\]\s*\{([^}]*)\}/,
  "roboto-slab": /:root\[data-font="roboto-slab"\]\s*\{([^}]*)\}/,
};

test("every typeface preset defines body/display/heading/control stacks", () => {
  for (const [name, pattern] of Object.entries(PRESETS)) {
    const body = block(pattern);
    for (const token of ["--pro-font-body", "--pro-font-display", "--pro-font-heading", "--pro-font-control"]) {
      assert.match(body, new RegExp(`${token}:`), `${name} missing ${token}`);
    }
  }
});

test("each preset is distinguishable in Bangla and Latin", () => {
  const bodies = Object.fromEntries(
    Object.entries(PRESETS).map(([name, pattern]) => [
      name,
      block(pattern).match(/--pro-font-body:\s*([^;]+);/)[1].trim(),
    ]),
  );
  const bangla = {
    default: "Hind Siliguri",
    rubik: "Noto Sans Bengali",
    "noto-serif": "Noto Serif Bengali",
    "roboto-slab": "Noto Serif Bengali",
  };
  for (const [name, stack] of Object.entries(bodies)) {
    assert.ok(stack.includes(bangla[name]), `${name} body stack lacks ${bangla[name]}: ${stack}`);
  }
  // No two presets resolve to the identical body stack.
  assert.equal(new Set(Object.values(bodies)).size, 4);
  // Latin differs where Bangla is shared (noto-serif vs roboto-slab).
  assert.match(bodies["roboto-slab"], /Roboto Slab/);
  assert.doesNotMatch(bodies["noto-serif"], /Roboto Slab/);
});

test("font stacks never reference undefined variables", () => {
  assert.doesNotMatch(tokens, /--font-google-sans/);
  // Any var(--font-*) used in a --pro-font-* stack must be defined in tokens.
  const defined = new Set([...tokens.matchAll(/(--font-[a-z-]+):/g)].map((m) => m[1]));
  for (const match of tokens.matchAll(/--pro-font-[a-z-]+:\s*([^;]+);/g)) {
    for (const ref of match[1].matchAll(/var\((--font-[a-z-]+)\)/g)) {
      assert.ok(defined.has(ref[1]), `${ref[1]} used but never defined`);
    }
  }
});

test("chosen fonts are actually loaded", () => {
  // Fonts load via a parallel <link> in the root layout, not a
  // serialized CSS @import in globals.css (performance fix).
  const layout = fs.readFileSync(
    new URL("../../src/app/layout.tsx", import.meta.url),
    "utf8",
  );
  for (const family of ["Manrope", "Hind+Siliguri", "Rubik", "Noto+Sans+Bengali", "Noto+Serif+Bengali", "Roboto+Slab"]) {
    assert.ok(layout.includes(family), `${family} missing from the font stylesheet link`);
  }
  assert.doesNotMatch(globals, /@import url\('https:\/\/fonts\.googleapis\.com/);
});

test("global rules route body and form controls through the token", () => {
  assert.match(tokens, /html\s*\{\s*font-family:\s*var\(--pro-font-body\)/);
  assert.match(tokens, /:where\(button, input, select, textarea, summary\)\s*\{\s*font-family:\s*inherit/);
  // Bangla text must not be pinned to one family in globals.
  assert.doesNotMatch(globals, /:lang\(bn\)\s*\{[^}]*font-family/);
});

test("Jibonrekha carries no local root-size, heading-token or container override", () => {
  const jr = fs.readFileSync(
    new URL("../../src/features/jibonrekha/studio/prototype-layout.css", import.meta.url),
    "utf8",
  );
  // 17px root base made every rem (type + spacing) bigger only in Jibonrekha.
  assert.doesNotMatch(jr, /106\.25%/);
  assert.doesNotMatch(jr, /html:has\(\.jr-prototype\)[^}]*font-size/);
  // Heading token must not be re-pointed at the display stack locally.
  assert.doesNotMatch(jr, /--pro-font-heading:\s*var\(--pro-font-display\)/);
  // Shell owns content width; no wider Jibonrekha container.
  assert.doesNotMatch(jr, /max-width:\s*(1180px|82rem)/);
  // Spacing rhythm comes from the shared density tokens.
  assert.match(jr, /\.jr-area-stack \{ display: grid; gap: var\(--pro-gap-section\); \}/);
  assert.match(jr, /\.jr-grid \{[^}]*gap: var\(--pro-gap-group\);/);
});
