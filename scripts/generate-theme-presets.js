#!/usr/bin/env node
/**
 * generate-theme-presets.js
 *
 * Emits one `src/webview/shared/themes/theme-<id>.css` file per curated preset
 * from `src/shared/flowThemePresets.ts` (spec 001-themes, ADR 0004). The CSS
 * only overrides semantic tokens; the base `flow-light.css` / `flow-dark.css`
 * mappings stay in place for the default `"flow"` preset.
 *
 *   node scripts/generate-theme-presets.js
 *   node scripts/generate-theme-presets.js --check
 */
"use strict";

const fs = require("fs");
const path = require("path");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..");
const CATALOG_FILE = path.join(ROOT, "src/shared/flowThemePresets.ts");
const OUT_DIR = path.join(ROOT, "src/webview/shared/themes");

function loadCatalog() {
  const source = fs.readFileSync(CATALOG_FILE, "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;
  const mod = { exports: {} };
  new Function("exports", "module", "require", js)(
    mod.exports,
    mod,
    require,
  );
  return mod.exports.FLOW_THEME_PRESETS;
}

function rgb(hex) {
  return hex
    .replace("#", "")
    .match(/../g)
    .map((part) => parseInt(part, 16));
}

function hex(channels) {
  return `#${channels
    .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()}`;
}

/** Mix `a` at `weight` with `b`. */
function mix(a, b, weight) {
  const ca = rgb(a);
  const cb = rgb(b);
  return hex(ca.map((v, i) => v * weight + cb[i] * (1 - weight)));
}

function alpha(color, a) {
  const [r, g, b] = rgb(color);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function tokensFor(mode, modeName) {
  const light = modeName === "light";
  const { bg, surface, border, text, muted, accent, accentSolid, accentInk, onAccent } = mode;
  const s = mode.syntax;
  const mutedInk = mix(muted, text, 0.68);
  const raised = mix(surface, bg, 0.45);
  const buttonBg = mix(surface, bg, 0.85);
  const hover = mix(surface, bg, 0.62);
  const subtitle = mix(muted, text, 0.74);
  const placeholder = mix(muted, text, 0.76);
  const disabled = mix(muted, bg, 0.55);
  const borderStrong = mix(border, muted, 0.6);
  const codeBorder = mix(border, muted, 0.6);
  const accentHover = mix(accent, text, 0.82);
  const accentSolidHover = mix(accentSolid, text, light ? 0.88 : 0.95);
  const accentSubtle = mix(accent, bg, 0.08);
  const accentBlueLight = mix(accent, bg, 0.16);
  const selected = mix(accent, bg, 0.10);
  const active = mix(accent, bg, 0.2);
  const additionBg = alpha(s.tag, 0.15);
  const deletionBg = alpha(s.keyword, 0.15);

  return [
    ["color-bg", bg],
    ["color-bg-sidebar", surface],
    ["color-bg-raised", raised],
    ["color-bg-elevated", raised],
    ["color-bg-input", light ? bg : surface],
    ["color-bg-button", buttonBg],
    ["color-bg-controls", buttonBg],
    ["color-bg-subtle", alpha(text, light ? 0.055 : 0.07)],
    ["color-bg-scrim", alpha("#000000", light ? 0.45 : 0.6)],

    ["color-fg", text],
    ["color-fg-muted", mutedInk],
    ["color-fg-subtle", subtitle],
    ["color-fg-placeholder", placeholder],
    ["color-fg-disabled", disabled],
    ["color-fg-inverse", light ? "#FFFFFF" : bg],
    ["color-fg-link", accentInk],
    ["color-fg-on-accent", onAccent],

    ["color-border", border],
    ["color-border-strong", borderStrong],
    ["color-border-subtle", alpha(text, 0.12)],
    ["color-focus", accentInk],

    ["color-accent", accent],
    ["color-accent-solid", accentSolid],
    ["color-accent-solid-hover", accentSolidHover],
    ["color-accent-text", accentInk],
    ["color-accent-hover", accentHover],
    ["color-accent-text-hover", mix(accentInk, text, 0.82)],
    ["color-accent-subtle", accentSubtle],

    ["color-hover", hover],
    ["color-selected", selected],
    ["color-active", active],
    ["color-pressed", alpha(light ? "#000000" : "#FFFFFF", light ? 0.08 : 0.06)],
    ["color-drag-over", alpha(accent, 0.07)],
    ["shadow-color", alpha("#000000", light ? 0.12 : 0.45)],
    ["accent-blue-light", accentBlueLight],

    ["editor-bg", bg],
    ["editor-fg", text],
    ["editor-selection-bg", alpha(accent, 0.18)],
    ["editor-cursor", text],
    ["editor-gutter-bg", surface],
    ["editor-gutter-fg", mutedInk],
    ["editor-code-block-background", mode.codeBg],
    ["editor-code-block-text", s.fg],

    ["syntax-monospace", s.keyword],
    ["syntax-monospace-bg", alpha(s.keyword, 0.1)],
    ["syntax-heading", text],
    ["syntax-link", accentInk],
    ["syntax-strong", text],
    ["syntax-emphasis", text],
    ["syntax-blockquote", mutedInk],
    ["syntax-comment", s.comment],

    ["code-bg", mode.codeBg],
    ["code-fg", s.fg],
    ["code-border", codeBorder],
    ["code-comment", s.comment],
    ["code-keyword", s.keyword],
    ["code-string", s.string],
    ["code-number", s.number],
    ["code-function", s.fn],
    ["code-symbol", s.symbol],
    ["code-tag", s.tag],
    ["code-addition-fg", s.tag],
    ["code-addition-bg", additionBg],
    ["code-deletion-fg", s.keyword],
    ["code-deletion-bg", deletionBg],

    ["hljs-color-default", s.fg],
    ["hljs-color-keyword", s.keyword],
    ["hljs-color-title", s.fn],
    ["hljs-color-literal", s.number],
    ["hljs-color-string", s.string],
    ["hljs-color-symbol", s.symbol],
    ["hljs-color-comment", s.comment],
    ["hljs-color-tag", s.tag],
    ["hljs-color-subst", s.fg],
    ["hljs-color-bullet", s.symbol],
    ["hljs-color-addition-fg", s.tag],
    ["hljs-color-addition-bg", additionBg],
    ["hljs-color-deletion-fg", s.keyword],
    ["hljs-color-deletion-bg", deletionBg],

    ["md-mermaid-edit-bg", mode.codeBg],
    ["ui-glow", alpha(accent, 0.35)],
    ["ui-glow-dim", alpha(accent, 0.18)],
  ];
}

function renderPreset(preset) {
  const block = (modeName) => {
    const lines = tokensFor(preset[modeName], modeName).map(
      ([name, value]) => `  --${name}: ${value};`,
    );
    const selector = `[data-theme="${modeName}"][data-theme-preset="${preset.id}"]`;
    return `${selector} {\n${lines.join("\n")}\n}`;
  };
  return `/* Generated by scripts/generate-theme-presets.js from
   src/shared/flowThemePresets.ts. Do not edit by hand; run
   \`npm run generate:theme-presets\`. */

@layer tokens {
${block("light")}

${block("dark")}
}
`;
}

function expectedFiles() {
  const presets = loadCatalog();
  return presets.map((preset) => ({
    id: preset.id,
    file: `theme-${preset.id}.css`,
    content: renderPreset(preset),
  }));
}

function main() {
  const checkOnly = process.argv.includes("--check");
  const expected = expectedFiles();
  const problems = [];
  for (const item of expected) {
    const target = path.join(OUT_DIR, item.file);
    const current = fs.existsSync(target)
      ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n")
      : null;
    if (current === item.content) continue;
    if (checkOnly) {
      problems.push(
        `${path.relative(ROOT, target)} is missing or stale; run npm run generate:theme-presets`,
      );
    } else {
      fs.writeFileSync(target, item.content);
      console.log(`generate:theme-presets  wrote ${path.relative(ROOT, target)}`);
    }
  }
  if (checkOnly && problems.length > 0) {
    for (const problem of problems) console.error(`lint:theme-presets  ${problem}`);
    process.exit(1);
  }
  if (checkOnly) console.log(`lint:theme-presets  OK (${expected.length} files)`);
}

if (require.main === module) main();
