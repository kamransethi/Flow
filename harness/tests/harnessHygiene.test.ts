/** @jest-environment node */
/**
 * Harness environment contracts from spec 209: host shell rules in the
 * guidance agents read, pre-commit warning suppression, and the CodeGraph
 * index kept out of git status.
 */
import * as fs from "fs";
import * as path from "path";
import { spawnSync } from "child_process";

const ROOT = path.resolve(__dirname, "../..");
const read = (...parts: string[]): string =>
  fs.readFileSync(path.join(ROOT, ...parts), "utf8");

describe("harness hygiene (spec 209)", () => {
  it("documents host-agnostic shell rules for build, wave and review agents", () => {
    const workflow = read("harness", "docs", "WORKFLOW.md");
    const wave = read(".opencode", "agents", "flow-wave.md");
    const review = read(".agents", "skills", "flow-review", "SKILL.md");
    const reviewer = read(".opencode", "agents", "flow-reviewer.md");
    const specReviewer = read(".opencode", "agents", "flow-spec-reviewer.md");
    const build = read(".agents", "skills", "flow-build", "SKILL.md");
    for (const text of [workflow, wave, review, reviewer, specReviewer]) {
      expect(text).toMatch(/Windows PowerShell 5\.1/);
      expect(text).toMatch(/POSIX/);
      expect(text).toMatch(/sed/);
      expect(text).toMatch(/rg -g '<glob>'/);
      expect(text).not.toMatch(/host shell is Windows PowerShell 5\.1\s*:/i);
    }
    for (const text of [workflow, build]) {
      expect(text).toMatch(/session\s+Location/i);
      expect(text).toMatch(/\bcd`?\s+alone\s+does\s+not\s+move\s+it/i);
    }
    expect(read("harness", "HARNESS.md")).toMatch(/session\s+Location/i);
    expect(workflow).toMatch(/exits 1/);
    expect(workflow).toMatch(/6–10\+ minutes/);
    expect(workflow).toMatch(
      /codegraph[\s\S]*optional|optional[\s\S]*codegraph/i,
    );
  });

  it("silences Node warning noise in the pre-commit hook so successful commits exit 0", () => {
    const hook = read("harness", "githooks", "pre-commit");
    expect(hook).toMatch(/^export NODE_NO_WARNINGS=1$/m);
  });

  it("ignores the CodeGraph index directory so an untracked index cannot block gate stamping", () => {
    const ignore = read(".gitignore");
    expect(ignore).toMatch(/^\.codegraph\/$/m);
    const r = spawnSync("git", ["check-ignore", "-q", ".codegraph/index"], {
      cwd: ROOT,
    });
    expect(r.status).toBe(0);
  });

  it("keeps the escaped-defect log present with seeded hand-test escapes", () => {
    const log = JSON.parse(
      read("harness", "state", "escaped-defects.json"),
    ) as { defects: Array<{ classification: string; status: string }> };
    expect(log.defects.length).toBeGreaterThanOrEqual(3);
    expect(log.defects.map((d) => d.classification)).toEqual(
      expect.arrayContaining([
        "seam-untested",
        "default-state",
        "fixture-scale",
      ]),
    );
  });

  it("keeps spec 250 dogfooding the validation-loop metadata", () => {
    const spec = read("specs", "250-comments-slash-validation", "spec.md");
    expect(spec).toContain("**Surfaces**:");
    expect(spec).toContain("**Default state**:");
    expect(spec).toContain("**Visual evidence**:");
    expect(spec).toContain("**Distinct from**:");
    expect(spec).toMatch(/\bAC-\d+\*\* \(Journey,/);
    expect(
      fs.existsSync(
        path.join(
          ROOT,
          "specs",
          "250-comments-slash-validation",
          "evidence",
          "comments-vs-alerts-light.png",
        ),
      ),
    ).toBe(true);
    expect(
      fs.existsSync(
        path.join(
          ROOT,
          "specs",
          "250-comments-slash-validation",
          "evidence",
          "comments-vs-alerts-dark.png",
        ),
      ),
    ).toBe(true);
  });

  it("keeps one feedback row per fragment, unique, and non-empty handoff fragments (spec 209)", () => {
    const feedbackDir = path.join(ROOT, "harness", "state", "feedback");
    const rows = fs
      .readdirSync(feedbackDir)
      .filter((name) => name.endsWith(".md") && name !== "README.md")
      .map((name) => {
        const lines = fs
          .readFileSync(path.join(feedbackDir, name), "utf8")
          .split(/\r?\n/)
          .filter((line) => line.trim().startsWith("|"));
        expect({ name, rows: lines.length }).toEqual({ name, rows: 1 });
        return lines[0].trim();
      });
    expect(rows.length).toBeGreaterThanOrEqual(25);
    expect(new Set(rows).size).toBe(rows.length);

    const handoffsDir = path.join(ROOT, "harness", "state", "handoffs");
    for (const name of fs
      .readdirSync(handoffsDir)
      .filter((n) => n.endsWith(".md") && n !== "README.md")) {
      const lines = fs
        .readFileSync(path.join(handoffsDir, name), "utf8")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      expect(lines.some((line) => !line.startsWith("#"))).toBe(true);
    }
  });
});
