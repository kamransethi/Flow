/** @jest-environment node */
/**
 * Spec 145 AC 13: byte budgets per bundle. The pure check lives in
 * scripts/lib/bundleBudgets.js (required by scripts/verify-build.js):
 *
 *   BUNDLE_BUDGETS: Record<distRelativeFile, bytes>
 *   checkBundleBudgets(sizes, budgets?) -> { ok, failures: {name,size,budget}[] }
 *   formatBudgetFailures(failures) -> string naming bundle, size and budget
 */
import * as fs from "fs";
import * as path from "path";
import { createRequire } from "module";

const LIB = path.resolve(__dirname, "../../../scripts/lib/bundleBudgets.js");
const VERIFY = path.resolve(__dirname, "../../../scripts/verify-build.js");

type Failure = { name: string; size: number; budget: number };
const lib = createRequire(__filename)(LIB) as {
  BUNDLE_BUDGETS: Record<string, number>;
  checkBundleBudgets(
    sizes: Record<string, number>,
    budgets?: Record<string, number>,
  ): { ok: boolean; failures: Failure[] };
  findMissingBundles(
    sizes: Record<string, number>,
    budgets?: Record<string, number>,
  ): string[];
  formatBudgetFailures(failures: Failure[]): string;
};

describe("checkBundleBudgets", () => {
  const budgets = { "webview.js": 1000, "extension.js": 500 };

  it("passes when every bundle is within budget, including exactly at it", () => {
    const r = lib.checkBundleBudgets(
      { "webview.js": 1000, "extension.js": 10 },
      budgets,
    );
    expect(r).toEqual({ ok: true, failures: [] });
  });

  it("fails one byte over, reporting name, size and budget", () => {
    const r = lib.checkBundleBudgets(
      { "webview.js": 1001, "extension.js": 10 },
      budgets,
    );
    expect(r.ok).toBe(false);
    expect(r.failures).toEqual([
      { name: "webview.js", size: 1001, budget: 1000 },
    ]);
  });

  it("reports every bundle that is over budget", () => {
    const r = lib.checkBundleBudgets(
      { "webview.js": 2000, "extension.js": 600 },
      budgets,
    );
    expect(r.failures.map((f) => f.name).sort()).toEqual([
      "extension.js",
      "webview.js",
    ]);
  });

  it("fails a bundle that has no budget, so a new bundle must add one", () => {
    const r = lib.checkBundleBudgets({ "brand-new.js": 5 }, budgets);
    expect(r.ok).toBe(false);
    expect(r.failures[0].name).toBe("brand-new.js");
  });

  it("formats a failure with name, size and budget", () => {
    const text = lib.formatBudgetFailures([
      { name: "webview.js", size: 1234567, budget: 1000000 },
    ]);
    expect(text).toContain("webview.js");
    expect(text).toContain("1234567");
    expect(text).toContain("1000000");
  });

  it("reports budgeted bundles that were not built", () => {
    expect(lib.findMissingBundles({ "extension.js": 10 }, budgets)).toEqual([
      "webview.js",
    ]);
    expect(
      lib.findMissingBundles({ "webview.js": 10, "extension.js": 10 }, budgets),
    ).toEqual([]);
  });
});

describe("the shipped budgets", () => {
  it.each([
    "webview.js",
    "extension.js",
    "graph.js",
    "settings.js",
    "drawing-panel.js",
    "pdf-panel.js",
    "office-panel.js",
    "bpmn-panel.js",
    "dmn-panel.js",
    "form-panel.js",
    "spreadsheet-panel.js",
  ])("has a positive byte budget for %s", (name) => {
    expect(lib.BUNDLE_BUDGETS[name]).toBeGreaterThan(0);
  });

  it("is enforced by verify-build.js", () => {
    const src = fs.readFileSync(VERIFY, "utf8");
    expect(src).toContain("bundleBudgets");
    expect(src).toMatch(/checkBundleBudgets/);
  });

  it("documents the headroom policy in the script", () => {
    expect(fs.readFileSync(LIB, "utf8")).toMatch(/headroom/i);
  });

  it("holds the current release bundles to their budgets when a release dist/ exists", () => {
    const dist = path.resolve(__dirname, "../../../dist");
    const extension = path.join(dist, "extension.js");
    // Debug builds have sourcemaps and are not what ships; skip them.
    if (!fs.existsSync(extension) || fs.existsSync(`${extension}.map`)) return;
    const sizeOf = (entry: string): number => {
      const stat = fs.statSync(entry);
      if (!stat.isDirectory()) return stat.size;
      return fs
        .readdirSync(entry)
        .reduce((total, name) => total + sizeOf(path.join(entry, name)), 0);
    };
    const sizes: Record<string, number> = {};
    for (const name of Object.keys(lib.BUNDLE_BUDGETS)) {
      const file = path.join(dist, name);
      if (fs.existsSync(file)) sizes[name] = sizeOf(file);
    }
    // A partial/stale local dist (for example an interrupted build) is not a
    // shipped package; verify-build enforces bundle presence on release builds.
    if (lib.findMissingBundles(sizes).length > 0) return;
    expect(lib.checkBundleBudgets(sizes).failures).toEqual([]);
  });
});
