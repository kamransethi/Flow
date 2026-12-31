"use strict";
/**
 * scripts/lib/bundleBudgets.js — byte budget per shipped bundle (spec 145
 * AC 13, ADR 0012), enforced by scripts/verify-build.js on release builds.
 *
 * Headroom policy: each budget is the release-build size measured on the date
 * in its comment (2026-12-22 after the packaging tuning unless noted), plus
 * 10 percent headroom, rounded up to the next KiB. A bundle over budget fails the build; raising a budget is
 * a deliberate, reviewed edit here (say why in the commit). A new bundle has
 * no budget and fails until one is added. Budgets apply to release builds
 * (`--prod --no-sourcemap`); debug builds are unminified and much larger.
 *
 * `webview.js` and `graph.js` were tightened on 2026-12-22 (previously
 * 9806208 and 1830912) after Mermaid and the 3D renderer moved out of their
 * bundles; `cli/flow.cjs` and several panels grew with their features and
 * were re-measured. Update the measured comment when a bundle changes.
 */

/** dist-relative bundle path -> maximum size in bytes. */
const BUNDLE_BUDGETS = {
  "webview.js": 5035008, // 4628796 measured 2026-12-30 (spec 260 shared button tokens)
  "webview.css": 493568, // 455117 measured 2026-12-30 (spec 260 shared button tokens)
  "extension.js": 3298304, // 3031014 measured 2026-12-28 (UTF-8 charset, spec 239)
  "semantic-worker.js": 65536, // 58782 measured 2026-12-22 (semantic index worker; spec 165)
  "cli/flow.cjs": 420864, // 381968 measured 2026-12-29 (spec 247 canonical tool registry: descriptions/examples ship in CLI help)
  "side-bundles/mermaid-parse.js": 5801984, // 5273749 measured 2026-12-22 (spec 166, ADR 0020)
  "side-bundles/ofk-engine.js": 2808832, // 2552651 measured 2026-12-22 (spec 168, ADR 0020)
  "side-bundles/ofk-data": 11332608, // 10301834 bytes of copied package data/ (icon art, grammar)
  "ofk-canvas": 18392064, // 16719293 measured 2026-12-22 (OpenFlowKit airgapped canvas)
  "ofk-file-editor.js": 189440, // 171540 measured 2026-12-30 (spec 260 shared viewer shell; +10% KiB headroom)
  "ofk-file-editor.css": 4096, // 3331 measured 2026-12-30 (spec 260 shared viewer shell CSS)
  "cli-diagram-panel.js": 194560, // 176065 measured 2026-12-30 (spec 260 shared viewer shell; +10% KiB headroom)
  "cli-diagram-panel.css": 3072, // 2368 measured 2026-12-30
  "graph.js": 1007616, // 915192 measured 2026-12-28 (spec 221 Canvas2D engine split; baseline 975774)
  "graph-engine.js": 90112, // 81473 measured 2026-12-28 (spec 221 lazy d3-force Canvas2D engine)
  "graph.css": 233472, // 211804 measured 2026-12-28 (spec 221 Canvas2D shell)
  "settings.js": 553984, // 503023 measured 2026-12-22
  "settings.css": 245760, // 223319 measured 2026-12-22
  "drawing-panel.js": 10399744, // 9454221 measured 2026-12-22
  "drawing-panel.css": 161792, // 146190 measured 2026-12-22
  "pdf-panel.js": 942080, // 855578 measured 2026-12-22
  "pdf-panel.css": 141312, // 127923 measured 2026-12-22
  "office-panel.js": 4097024, // 3724018 measured 2026-12-22
  "office-panel.css": 9216, // 7805 measured 2026-12-30 (spec 260 shared primary token)
  "diagram-viewer.js": 197632, // 180011 measured 2026-12-30 (spec 260 primary actions; spec 249 toolbar header items)
  "diagram-viewer.css": 4096, // 3257 measured 2026-12-24 (viewer scrollbars and Edit source pane; spec 215)
  "html-outline-panel.js": 440320, // 400127 measured 2026-12-22
  "html-outline-panel.css": 10240, // 9094 measured 2026-12-22
  "skills-panel.js": 575488, // 522736 measured 2026-12-22
  "skills-panel.css": 232448, // 210894 measured 2026-12-22
  "home-panel.js": 424960, // 404569 measured 2026-12-28 (spec 237 Flow Home v0)
  "home-panel.css": 228352, // 214092 measured 2026-12-28 (spec 237 Flow Home v0)
  "bpmn-panel.js": 1502208, // 1364923 measured 2026-12-22
  "bpmn-panel.css": 48128, // 43738 measured 2026-12-22
  "dmn-panel.js": 1744896, // 1586033 measured 2026-12-22
  "dmn-panel.css": 80896, // 72911 measured 2026-12-22
  "form-panel.js": 1952768, // 1775161 measured 2026-12-22
  "form-panel.css": 132096, // 119249 measured 2026-12-22
  "spreadsheet-panel.js": 1222656, // 1111415 measured 2026-12-22
  "spreadsheet-panel.css": 126976, // 114690 measured 2026-12-22
  "sheet-panel.js": 1224704, // 1111828 measured 2026-12-28 (spec 239, UTF-8 charset)
  "sheet-panel.css": 128000, // 114418 measured 2026-12-28 (spec 239)
  "mermaid.min.js": 6044672, // 5494801 measured 2026-12-22
};

/**
 * Eager JavaScript budget (spec 235 P0/P1, G4). Sums the bundles every
 * Markdown editor load downloads eagerly: extension.js + webview.js.
 * mermaid.min.js is on-demand since P0 and has its own bundle budget.
 * P0 gates at 7,800,000 bytes (7,714,391 measured 2026-12-31 after the
 * 2026-12-29/30 Flow Home cockpit and feature-flag work; raised from
 * 7,700,000 with owner approval for the hand-test RC); P1 turns on the
 * 6,000,000-byte hard gate.
 */
const EAGER_JS_BUDGET = 7800000;
const EAGER_JS_P1_HARD_BUDGET = 6000000;
const EAGER_JS_BUNDLES = ["extension.js", "webview.js"];

function eagerJsTotal(sizes, bundles = EAGER_JS_BUNDLES) {
  return bundles.reduce((sum, name) => sum + (sizes[name] ?? 0), 0);
}

/**
 * @param {Record<string, number>} sizes
 * @param {number} [budget]
 * @param {string[]} [bundles]
 * @returns {{ ok: boolean, total: number, budget: number, bundles: string[] }}
 */
function checkEagerJsBudget(sizes, budget = EAGER_JS_BUDGET, bundles = EAGER_JS_BUNDLES) {
  const total = eagerJsTotal(sizes, bundles);
  return { ok: total <= budget, total, budget, bundles: [...bundles] };
}

function formatEagerJsFailure(result) {
  const over = result.total - result.budget;
  return `eager JS (${result.bundles.join(" + ")}): ${result.total} bytes, budget ${result.budget} bytes (+${over})`;
}

/**
 * Compares measured sizes with budgets. Every measured bundle needs a
 * budget; a bundle absent from `sizes` is not checked.
 * @param {Record<string, number>} sizes
 * @param {Record<string, number>} [budgets]
 * @returns {{ ok: boolean, failures: { name: string, size: number, budget: number }[] }}
 */
function checkBundleBudgets(sizes, budgets = BUNDLE_BUDGETS) {
  const failures = [];
  for (const [name, size] of Object.entries(sizes)) {
    const budget = budgets[name] ?? 0;
    if (size > budget) failures.push({ name, size, budget });
  }
  return { ok: failures.length === 0, failures };
}

/** Names present in `budgets` with no measured size (the bundle was not built). */
function findMissingBundles(sizes, budgets = BUNDLE_BUDGETS) {
  return Object.keys(budgets).filter((name) => !(name in sizes));
}

/** One line per failure: bundle, size and budget in bytes. */
function formatBudgetFailures(failures) {
  return failures
    .map(({ name, size, budget }) =>
      budget === 0
        ? `dist/${name}: ${size} bytes, no budget — add one to scripts/lib/bundleBudgets.js`
        : `dist/${name}: ${size} bytes, budget ${budget} bytes (+${size - budget})`,
    )
    .join("\n");
}

module.exports = {
  BUNDLE_BUDGETS,
  EAGER_JS_BUDGET,
  EAGER_JS_P1_HARD_BUDGET,
  EAGER_JS_BUNDLES,
  eagerJsTotal,
  checkEagerJsBudget,
  formatEagerJsFailure,
  checkBundleBudgets,
  findMissingBundles,
  formatBudgetFailures,
};
