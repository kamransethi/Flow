/** @jest-environment node */
/**
 * Spec 145 ESLint ratchets (AC 1, 2, 8, 9, 10), black-box through the repo's
 * real eslint.config.js: lint a fixture string at a planted path and read the
 * rule ids that fire, then check the effective per-file config so a baseline
 * entry that no longer applies (stale) is caught: every file that does not
 * currently break a rule must be held to it.
 */
import * as fs from "fs";
import * as path from "path";
import { spawnSync } from "child_process";

const ROOT = path.resolve(__dirname, "../../..");
const SRC = path.join(ROOT, "src");
jest.setTimeout(240000);

// ESLint 10 loads the flat config with a dynamic import, which Jest's VM
// cannot run, so the probe runs in a child Node process and speaks JSON.
const PROBE = `
const { ESLint } = require("eslint");
let raw = "";
process.stdin.on("data", (d) => (raw += d));
process.stdin.on("end", async () => {
  const req = JSON.parse(raw);
  const eslint = new ESLint({ cwd: req.cwd });
  let out;
  if (req.kind === "lint") {
    out = [];
    for (const it of req.items) {
      const [res] = await eslint.lintText(it.text, { filePath: it.file });
      out.push(res.messages.map((m) => m.ruleId || ""));
    }
  } else {
    out = {};
    for (const f of req.files) {
      const cfg = await eslint.calculateConfigForFile(f);
      out[f] = {};
      for (const r of req.rules) out[f][r] = (cfg.rules || {})[r];
    }
  }
  process.stdout.write(JSON.stringify(out));
});
`;

function probe<T>(req: Record<string, unknown>): T {
  const r = spawnSync(process.execPath, ["-e", PROBE], {
    cwd: ROOT,
    input: JSON.stringify({ cwd: ROOT, ...req }),
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
  if (r.status !== 0) throw new Error(r.stderr);
  return JSON.parse(r.stdout) as T;
}

function lintBatch(items: { text: string; rel: string }[]): string[][] {
  return probe<string[][]>({
    kind: "lint",
    items: items.map((i) => ({ text: i.text, file: path.join(ROOT, i.rel) })),
  });
}

function ruleIds(text: string, rel: string): string[] {
  return lintBatch([{ text, rel }])[0];
}

function productionFiles(dir = SRC): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "__tests__" || e.name === "__mocks__") continue;
      out.push(...productionFiles(full));
    } else if (/\.tsx?$/.test(e.name) && !e.name.endsWith(".d.ts")) {
      out.push(full);
    }
  }
  return out;
}

const read = (f: string) => fs.readFileSync(f, "utf8");
const lineCount = (f: string) => read(f).split("\n").length;

type RuleConfig = unknown[] | number | string | undefined;
function ruleConfigs(files: string[], rule: string): Map<string, RuleConfig> {
  const res = probe<Record<string, Record<string, RuleConfig>>>({
    kind: "config",
    files,
    rules: [rule],
  });
  return new Map(files.map((f) => [f, res[f][rule]]));
}
const severity = (c: RuleConfig): number => {
  const s = Array.isArray(c) ? c[0] : c;
  if (s === "error" || s === 2) return 2;
  if (s === "warn" || s === 1) return 1;
  return 0;
};

describe("no-restricted-imports: prosemirror-* (AC 1)", () => {
  it.each(["prosemirror-tables", "prosemirror-state", "prosemirror-view"])(
    "rejects %s under src/",
    (mod) => {
      const ids = ruleIds(
        `import * as pm from "${mod}";\nexport { pm };\n`,
        "src/webview/utils/newThing.ts",
      );
      expect(ids).toContain("no-restricted-imports");
    },
  );

  it("still allows @tiptap/pm/tables", () => {
    const ids = ruleIds(
      'import { CellSelection } from "@tiptap/pm/tables";\nexport { CellSelection };\n',
      "src/webview/utils/newThing.ts",
    );
    expect(ids).not.toContain("no-restricted-imports");
  });

  it("leaves no prosemirror-* import in src/", () => {
    const offenders = productionFiles().filter((f) =>
      /from\s+["']prosemirror-/.test(read(f)),
    );
    expect(offenders.map((f) => path.relative(ROOT, f))).toEqual([]);
  });

  it("drops prosemirror-tables as a direct dependency", () => {
    const pkg = JSON.parse(read(path.join(ROOT, "package.json"))) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    expect(pkg.dependencies?.["prosemirror-tables"]).toBeUndefined();
    expect(pkg.devDependencies?.["prosemirror-tables"]).toBeUndefined();
  });
});

describe("no-restricted-imports: child_process (AC 2)", () => {
  it("rejects child_process in a new file", () => {
    const ids = ruleIds(
      'import { spawn } from "child_process";\nexport { spawn };\n',
      "src/features/brandNewThing.ts",
    );
    expect(ids).toContain("no-restricted-imports");
  });

  it("rejects the node: prefixed form too", () => {
    const ids = ruleIds(
      'import { exec } from "node:child_process";\nexport { exec };\n',
      "src/features/brandNewThing.ts",
    );
    expect(ids).toContain("no-restricted-imports");
  });

  it("allows runProcess's home, src/core/graph/uvRuntime.ts", () => {
    const f = path.join(ROOT, "src/core/graph/uvRuntime.ts");
    const ids = ruleIds(
      'import { spawn } from "child_process";\nexport { spawn };\n',
      "src/core/graph/uvRuntime.ts",
    );
    expect(fs.existsSync(f)).toBe(true);
    expect(ids).not.toContain("no-restricted-imports");
  });

  it("holds every production file that does not import it to the ban (no stale baseline)", () => {
    const stale: string[] = [];
    const files = productionFiles().filter(
      (f) =>
        !/child_process/.test(read(f)) &&
        !f.endsWith("src/core/graph/uvRuntime.ts") &&
        !f.endsWith("src/core/graph/toolProbe.ts"),
    );
    const cfgs = ruleConfigs(files, "no-restricted-imports");
    for (const f of files) {
      const cfg = cfgs.get(f);
      if (
        severity(cfg) !== 2 ||
        !JSON.stringify(cfg).includes("child_process")
      ) {
        stale.push(path.relative(ROOT, f));
      }
    }
    expect(stale).toEqual([]);
  });
});

describe("no-explicit-any (AC 8)", () => {
  it("is an error and rejects a new `as any`", () => {
    const ids = ruleIds(
      "export const f = (x: unknown) => x as any;\n",
      "src/webview/features/newThing.ts",
    );
    expect(ids).toContain("@typescript-eslint/no-explicit-any");
  });

  it("only exempts files that still contain `any` (no stale override)", () => {
    const stale: string[] = [];
    const files = productionFiles();
    const cfgs = ruleConfigs(files, "@typescript-eslint/no-explicit-any");
    for (const f of files) {
      const cfg = cfgs.get(f);
      if (severity(cfg) !== 2 && !/(:|\bas|<)\s*any\b/.test(read(f))) {
        stale.push(path.relative(ROOT, f));
      }
    }
    expect(stale).toEqual([]);
  });
});

describe("max-lines 800 with a shrink-only file baseline (AC 9)", () => {
  it("rejects a new 801-line file", () => {
    const ids = ruleIds(
      "export const a = 1;\n".repeat(801),
      "src/features/brandNewBig.ts",
    );
    expect(ids).toContain("max-lines");
  });

  it("accepts a new 800-line file", () => {
    const ids = ruleIds(
      "// c\n".repeat(799) + "export const a = 1;",
      "src/features/brandNewBig.ts",
    );
    expect(ids).not.toContain("max-lines");
  });

  it("counts blank lines towards the limit", () => {
    const ids = ruleIds("\n".repeat(801), "src/features/brandNewBig.ts");
    expect(ids).toContain("max-lines");
  });

  it("lets a baselined file stay as is but not grow by a line", () => {
    const big = productionFiles().filter((f) => lineCount(f) > 800);
    expect(big.length).toBeGreaterThan(0);
    const growable: string[] = [];
    const rejected: string[] = [];
    const rels = big.map((f) => path.relative(ROOT, f));
    const now = lintBatch(big.map((f, i) => ({ text: read(f), rel: rels[i] })));
    const grown = lintBatch(
      big.map((f, i) => ({ text: read(f) + "\n// one more\n", rel: rels[i] })),
    );
    rels.forEach((rel, i) => {
      if (now[i].includes("max-lines")) rejected.push(rel);
      if (!grown[i].includes("max-lines")) growable.push(rel);
    });
    expect({ rejected, growable }).toEqual({ rejected: [], growable: [] });
  });

  it("holds every file at or under 800 lines to 800 (no stale baseline entry)", () => {
    const stale: string[] = [];
    const files = productionFiles().filter((f) => lineCount(f) <= 800);
    const cfgs = ruleConfigs(files, "max-lines");
    for (const f of files) {
      const cfg = cfgs.get(f);
      const opt = Array.isArray(cfg) ? cfg[1] : undefined;
      const limit =
        typeof opt === "number"
          ? opt
          : (opt as { max?: number } | undefined)?.max;
      if (severity(cfg) !== 2 || limit !== 800) {
        stale.push(path.relative(ROOT, f));
      }
    }
    expect(stale).toEqual([]);
  });
});

describe("no-console in the webview (AC 10)", () => {
  it("rejects a new console.* under src/webview/", () => {
    const ids = ruleIds(
      'export function f() { console.log("x"); }\n',
      "src/webview/features/brandNewThing.ts",
    );
    expect(ids).toContain("no-console");
  });

  it("does not apply to the extension host (host-console is a lint:arch rule)", () => {
    const ids = ruleIds(
      'export function f() { console.log("x"); }\n',
      "src/features/brandNewThing.ts",
    );
    expect(ids).not.toContain("no-console");
  });

  it("holds every webview file without console.* to the rule (no stale baseline)", () => {
    const stale: string[] = [];
    const files = productionFiles(path.join(SRC, "webview")).filter(
      (f) => !/\bconsole\./.test(read(f)),
    );
    const cfgs = ruleConfigs(files, "no-console");
    for (const f of files) {
      if (severity(cfgs.get(f)) !== 2) {
        stale.push(path.relative(ROOT, f));
      }
    }
    expect(stale).toEqual([]);
  });
});
