/** @jest-environment node */
/**
 * harness/checks/lint-docs.js: every path, `FILE.md § Section` pointer and relative
 * link in the agent guidance must resolve. Guards against the drift spec 128
 * §12.1 found (moved components, deleted files, renamed headings).
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import { createRequire } from "module";

const SCRIPT = path.resolve(__dirname, "../checks/lint-docs.js");

const { lintDocs, pathToken, sectionExists, slug } = createRequire(__filename)(
  SCRIPT,
) as {
  lintDocs(root: string): { checked: number; problems: string[] };
  pathToken(span: string): { kind: string; token: string } | null;
  sectionExists(headings: string[], section: string): boolean;
  slug(heading: string): string;
};

describe("pathToken", () => {
  it("classifies rooted, tail and bare source paths", () => {
    expect(pathToken("src/core/logger.ts")).toEqual({
      kind: "rooted",
      token: "src/core/logger.ts",
    });
    expect(pathToken("core/logger.ts")?.kind).toBe("tail");
    expect(pathToken("logger.ts")?.kind).toBe("name");
  });

  it("strips a :line suffix and ignores prose, commands and build output", () => {
    expect(pathToken("src/a.ts:12-20")?.token).toBe("src/a.ts");
    expect(pathToken("npm run lint:docs")).toBeNull();
    expect(pathToken("logInfo(scope, msg)")).toBeNull();
    expect(pathToken("dist/webview.js")).toBeNull();
    expect(pathToken("https://example.com/a.ts")).toBeNull();
  });
});

describe("sectionExists", () => {
  const headings = [
    "8.1 The feedback decision rule",
    'Verification gates — run before saying "done"',
    "Before you build X, use Y",
  ];

  it("matches by number, abbreviation or a pointer that runs on into prose", () => {
    expect(sectionExists(headings, "8.1")).toBe(true);
    expect(sectionExists(headings, "Verification gates.")).toBe(true);
    expect(sectionExists(headings, "Before you build X, use Y for that")).toBe(
      true,
    );
  });

  it("rejects a heading that does not exist", () => {
    expect(sectionExists(headings, "8.7")).toBe(false);
    expect(sectionExists(headings, "Dialog registry")).toBe(false);
  });
});

describe("slug", () => {
  it("follows GitHub's anchor rules", () => {
    expect(slug("Module map — extension host")).toBe(
      "module-map--extension-host",
    );
    expect(slug("1. Principles — the Flow look")).toBe(
      "1-principles--the-flow-look",
    );
  });
});

describe("lint-docs on a fixture tree", () => {
  let root: string;
  const write = (rel: string, text: string): void => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  };

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "lint-docs-"));
    write("src/core/logger.ts", "");
    write("harness/docs/TESTING.md", "# Testing\n\n## The Testing Contract\n");
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it("passes when every reference resolves", () => {
    write(
      "AGENTS.md",
      [
        "Log with `src/core/logger.ts` (`core/logger.ts:3`).",
        "Tests: `TESTING.md § The Testing Contract`.",
        "See [Testing](harness/docs/TESTING.md#the-testing-contract).",
        "```",
        "`src/inside/a/fence.ts` is not checked",
        "```",
        "Planned: `src/services/hostAgent.ts` <!-- lint-docs-ignore -->",
      ].join("\n"),
    );
    expect(lintDocs(root).problems).toEqual([]);
  });

  it("reports a missing path, section and anchor", () => {
    write(
      "AGENTS.md",
      [
        "Moved: `src/webview/chrome/settings/InlineStatus.tsx`.",
        "Gone: `TESTING.md § Dialog registry`.",
        "Bad anchor: [x](harness/docs/TESTING.md#nope).",
      ].join("\n"),
    );
    const { problems } = lintDocs(root);
    expect(problems).toHaveLength(3);
    expect(problems[0]).toContain("InlineStatus.tsx");
    expect(problems.join("\n")).toContain("Dialog registry");
    expect(problems.join("\n")).toContain("#nope");
  });

  it("resolves a bare ADR file name in docs/adr (ADR 0019)", () => {
    write("docs/adr/0001-app.md", "# ADR 0001\n\n## Rule\n");
    write("docs/adr/0019-harness.md", "# ADR 0019\n\n## Rule\n");
    write(
      "AGENTS.md",
      "App: `0001-app.md § Rule`. Harness: `0019-harness.md § Rule`.",
    );
    expect(lintDocs(root).problems).toEqual([]);
  });

  it("skips vendored skills and upstream Spec Kit skills but scans Flow skills in .agents/skills", () => {
    write(
      "skills-lock.json",
      JSON.stringify({ version: 1, skills: { vendored: { source: "local" } } }),
    );
    write(
      ".opencode/skills/vendored/SKILL.md",
      "Use `scripts/not-bundled.py` in the upstream skill.",
    );
    write(
      ".opencode/skills/repo-skill/SKILL.md",
      "Use `scripts/missing.ts` in the repo skill.",
    );
    write(
      ".agents/skills/flow-demo/SKILL.md",
      "Use `src/missing-flow.ts` in the Flow skill.",
    );
    write(
      ".agents/skills/speckit-assess-demo/SKILL.md",
      [
        "---",
        "name: speckit-assess-demo",
        "metadata:",
        "  author: spec-kit-core",
        "---",
        "Use `specs/999-example` in the upstream skill.",
      ].join("\n"),
    );
    write(
      ".agents/skills/speckit-core-demo/SKILL.md",
      [
        "---",
        "name: speckit-core-demo",
        "metadata:",
        '  author: "github-spec-kit"',
        "---",
        "Use `FEATURE_DIR/spec.md` in the upstream skill.",
      ].join("\n"),
    );
    const { problems } = lintDocs(root);
    expect(problems.some((p) => p.includes("repo-skill/SKILL.md"))).toBe(true);
    expect(problems.some((p) => p.includes("flow-demo/SKILL.md"))).toBe(true);
    expect(problems.some((p) => p.includes("speckit-assess-demo"))).toBe(false);
    expect(problems.some((p) => p.includes("speckit-core-demo"))).toBe(false);
    expect(problems).toHaveLength(2);
  });

  it("exits non-zero from the CLI on a broken reference", () => {
    write("AGENTS.md", "`src/missing.ts`");
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, LINT_DOCS_ROOT: root },
      encoding: "utf8",
    });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("src/missing.ts");
  });

  it("reports missing npm scripts and node script paths", () => {
    write("package.json", JSON.stringify({ scripts: { test: "jest" } }));
    write(
      "AGENTS.md",
      "Run `npm run test`, not `npm run missing:script`. Also `node scripts/gone.js`.",
    );
    const problems = lintDocs(root).problems.join("\n");
    expect(problems).toContain('npm script "missing:script" does not exist');
    expect(problems).toContain("node script `scripts/gone.js` does not exist");
    expect(problems).not.toContain('npm script "test" does not exist');
  });

  it("normalizes Windows paths, survives bad URIs and nested fences", () => {
    write("src/shared/file.ts", "");
    write(
      "AGENTS.md",
      [
        "Win: `src\\shared\\file.ts`.",
        "Malformed: [doc](bad%zz.md).",
        "````markdown",
        "```",
        "`src/inside/nested/fence.ts`",
        "```",
        "````",
      ].join("\n"),
    );
    const { problems } = lintDocs(root);
    expect(problems.join("\n")).not.toContain("src\\shared\\file.ts");
    expect(problems.join("\n")).toContain("malformed");
    expect(problems.join("\n")).not.toContain("inside/nested");
  });

  it("scans harness/HARNESS.md as guidance", () => {
    write("harness/HARNESS.md", "See `src/missing.ts`.\n");
    const problems = lintDocs(root).problems.join("\n");
    expect(problems).toContain("harness/HARNESS.md");
  });

  it("scans specs (with their acceptance folders) and docs/adr", () => {
    write("package.json", JSON.stringify({ scripts: {} }));
    write("specs/001-demo/spec.md", "See `src/missing.ts`.\n");
    write("specs/001-demo/acceptance/demo.md", "See `docs/missing.md`.\n");
    write("docs/adr/0001-app.md", "See `harness/docs/missing.md`.\n");
    const problems = lintDocs(root).problems.join("\n");
    expect(problems).toContain("specs/001-demo/spec.md");
    expect(problems).toContain("specs/001-demo/acceptance/demo.md");
    expect(problems).toContain("docs/adr/0001-app.md");
  });
});
