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
type EagerResult = {
  ok: boolean;
  total: number;
  budget: number;
  bundles: string[];
};
const lib = createRequire(__filename)(LIB) as {
  BUNDLE_BUDGETS: Record<string, number>;
  EAGER_JS_BUDGET: number;
  EAGER_JS_P1_HARD_BUDGET: number;
  EAGER_JS_BUNDLES: string[];
  eagerJsTotal(sizes: Record<string, number>, bundles?: string[]): number;
  checkEagerJsBudget(
    sizes: Record<string, number>,
    budget?: number,
    bundles?: string[],
  ): EagerResult;
  formatEagerJsFailure(result: EagerResult): string;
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

describe("eager JS budget (spec 235 P0)", () => {
  const sizes = { "extension.js": 3_000_000, "webview.js": 4_600_000 };

  it("sums only the eager bundles (extension + webview; Mermaid is on-demand)", () => {
    expect(lib.EAGER_JS_BUNDLES).toEqual(["extension.js", "webview.js"]);
    expect(lib.eagerJsTotal({ ...sizes, "mermaid.min.js": 5_500_000 })).toBe(
      7_600_000,
    );
  });

  it("passes at the budget and fails one byte over with a clear message", () => {
    expect(lib.checkEagerJsBudget(sizes, 7_600_000).ok).toBe(true);
    const over = lib.checkEagerJsBudget(sizes, 7_599_999);
    expect(over.ok).toBe(false);
    expect(over.total).toBe(7_600_000);
    const message = lib.formatEagerJsFailure(over);
    expect(message).toContain("extension.js + webview.js");
    expect(message).toContain("7600000");
    expect(message).toContain("7599999");
    expect(message).toContain("+1");
  });

  it("keeps the P0 ratchet at 7.8 MB toward the 6,000,000 B P1 hard gate", () => {
    expect(lib.EAGER_JS_BUDGET).toBe(7_800_000);
    expect(lib.EAGER_JS_P1_HARD_BUDGET).toBe(6_000_000);
    expect(lib.EAGER_JS_BUDGET).toBeGreaterThan(lib.EAGER_JS_P1_HARD_BUDGET);
  });

  it("is enforced by verify-build.js", () => {
    const src = fs.readFileSync(VERIFY, "utf8");
    expect(src).toContain("checkEagerJsBudget");
    expect(src).toContain("formatEagerJsFailure");
  });
});

describe("the shipped budgets", () => {
  it.each([
    "webview.js",
    "extension.js",
    "graph.js",
    "graph-engine.js",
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

  it("checks the lazy graph engine bundle presence and symbols", () => {
    const src = fs.readFileSync(VERIFY, "utf8");
    expect(src).toMatch(/graphEngineJs:\s*\{/);
    expect(src).toMatch(/file:\s*['"]dist\/graph-engine\.js['"]/);
    expect(src).toMatch(/required:\s*\[[^\]]*['"]FLOW_GRAPH_ENGINE['"]/);
    expect(src).toMatch(/required:\s*\[[^\]]*['"]setVisibleGraph['"]/);
    expect(src).toContain("bundleName === 'graphEngineJs'");
  });

  it("keeps force-graph out of the package and lockfile while d3-force ships", () => {
    const root = path.resolve(__dirname, "../../..");
    const pkg = JSON.parse(
      fs.readFileSync(path.join(root, "package.json"), "utf8"),
    ) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    expect(pkg.dependencies?.["force-graph"]).toBeUndefined();
    expect(pkg.devDependencies?.["force-graph"]).toBeUndefined();
    const d3Force =
      pkg.dependencies?.["d3-force"] ?? pkg.devDependencies?.["d3-force"];
    expect(d3Force).toBeTruthy();
    const lock = fs.readFileSync(path.join(root, "package-lock.json"), "utf8");
    expect(lock).not.toMatch(/"node_modules\/force-graph"/);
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
    expect(lib.checkEagerJsBudget(sizes).ok).toBe(true);
  });
});
