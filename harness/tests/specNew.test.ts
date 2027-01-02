/** @jest-environment node */
/**
 * spec:new scaffolding (harness/docs/WORKFLOW.md § Spec lifecycle): creates
 * tracked spec/plan/tasks/checklist files, copies a mockup into the spec
 * folder, and passes lint:specs.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const { createSpec } = createRequire(__filename)(
  path.join(REPO, "harness/lib/specs.js"),
) as {
  createSpec(
    root: string,
    opts: { name: string; mockup?: string; today?: string },
  ): {
    dir: string;
    spec: string;
    plan: string;
    tasks: string;
    checklist: string;
    mockup: string;
  };
};
const { lintSpecs } = createRequire(__filename)(
  path.join(REPO, "harness/checks/lint-specs.js"),
) as {
  lintSpecs(root: string): {
    checked: number;
    problems: string[];
    advisories: string[];
  };
};

describe("spec:new", () => {
  let root: string;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "spec-new-"));
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it("creates a spec-kit scaffold that passes lint:specs once Understanding is filled", () => {
    const result = createSpec(root, {
      name: "Focus Timer",
      today: "2026-12-20",
    });
    expect(result.dir).toBe("specs/001-focus-timer");
    expect(result.mockup).toBe("(manual)");
    for (const file of ["spec.md", "plan.md", "tasks.md", "checklist.md"]) {
      expect(fs.existsSync(path.join(root, result.dir, file))).toBe(true);
    }
    expect(
      fs.readFileSync(path.join(root, result.checklist), "utf8"),
    ).toContain("Spec review recorded in `spec-review.md`");
    const specText = fs.readFileSync(path.join(root, result.spec), "utf8");
    expect(specText).toContain("**Status**: Draft");
    expect(specText).toContain("**Workflow**: spec-kit");
    expect(specText).toContain("**FR-001**");
    expect(specText).toContain("**AC-001** (FR-001)");

    const understanding = specText.indexOf("## Understanding");
    const approaches = specText.indexOf("## Approaches considered");
    const problem = specText.indexOf("## Problem");
    expect(understanding).toBeGreaterThan(-1);
    expect(approaches).toBeGreaterThan(understanding);
    expect(problem).toBeGreaterThan(approaches);
    expect(specText).toMatch(/goal/i);
    expect(specText).toMatch(/scope/i);
    expect(specText).toMatch(/assumptions?/i);
    expect(specText).toMatch(/exclusions?/i);
    expect(specText).toMatch(/paraphrase/i);
    const approachesText = specText.slice(approaches, problem);
    expect(approachesText).toMatch(/alternative|option/i);
    expect(approachesText).toMatch(/chosen/i);
    expect(
      (approachesText.match(/^(-|\*)\s/gm) || []).length,
    ).toBeGreaterThanOrEqual(2);

    // The scaffold prompt is not concrete understanding: lint rejects it until filled.
    expect(lintSpecs(root).problems).toEqual([
      expect.stringContaining("## Understanding"),
    ]);
    const filled = specText.replace(
      /## Understanding[\s\S]*?## Approaches considered/,
      [
        "## Understanding",
        "",
        "The owner wants a focus timer in the editor that counts down a set",
        "interval and warns when it reaches zero.",
        "",
        "## Approaches considered",
        "",
      ].join("\n"),
    );
    fs.writeFileSync(path.join(root, result.spec), filled);
    expect(lintSpecs(root)).toEqual({
      checked: 1,
      problems: [],
      advisories: [],
    });
  });

  it("copies a mockup HTML into the spec folder", () => {
    fs.writeFileSync(
      path.join(root, "mockup.html"),
      '<section data-screen="x"></section>',
    );
    const result = createSpec(root, {
      name: "Mockup Demo",
      mockup: "mockup.html",
      today: "2026-12-20",
    });
    expect(result.mockup).toBe("specs/001-mockup-demo/mockup.html");
    expect(fs.readFileSync(path.join(root, result.mockup), "utf8")).toContain(
      "data-screen",
    );
    expect(fs.readFileSync(path.join(root, result.spec), "utf8")).toContain(
      "**Mockup**: `specs/001-mockup-demo/mockup.html`",
    );
  });

  it("runs from the CLI with SPEC_NEW_ROOT", () => {
    const cli = path.join(REPO, "harness/bin/spec-new.js");
    const run = spawnSync(process.execPath, [cli, "CLI Feature"], {
      cwd: root,
      env: { ...process.env, SPEC_NEW_ROOT: root },
      encoding: "utf8",
    });
    expect(run.status).toBe(0);
    expect(run.stdout).toContain("specs/001-cli-feature/spec.md");
    expect(
      fs.existsSync(path.join(root, "specs/001-cli-feature/tasks.md")),
    ).toBe(true);
  });

  it("rejects a missing mockup or a directory before creating the spec folder", () => {
    expect(() =>
      createSpec(root, { name: "Missing", mockup: "nope.html" }),
    ).toThrow(/mockup not found/);
    expect(fs.existsSync(path.join(root, "specs/001-missing"))).toBe(false);
    fs.mkdirSync(path.join(root, "mocks"));
    expect(() => createSpec(root, { name: "Dir", mockup: "mocks" })).toThrow(
      /mockup must be a file/,
    );
    expect(fs.existsSync(path.join(root, "specs/001-dir"))).toBe(false);
  });
});
