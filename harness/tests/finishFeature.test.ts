/** @jest-environment node */
/**
 * ADR 0019 / ADR 0029: finishing a feature branch built in a worktree.
 * `finishFeature({ repo, branch, base, spec, runTests, measure, today })`:
 *   1. refuses when the feature worktree has any change, the base checkout has
 *      uncommitted tracked changes, or no spec is associated with the branch
 *      (nothing is merged);
 *   2. measures the run's cost and merges the branch into the base checkout (or
 *      fast-forwards the base when no checkout has it);
 *   3. after the merge, appends the cost row to the owning spec's cost.md and
 *      removes harness/state/branches/<slug>.md in one commit on the base
 *      checkout (on the branch when no checkout has the base);
 *   4. runs the tests on the base unless the merge is a fast-forward (the gate
 *      already tested that tree);
 *   5. removes every finished worktree and its branch.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawn, spawnSync } from "child_process";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const { finishFeature } = createRequire(__filename)(
  path.join(REPO, "harness/lib/finishFeature.js"),
) as {
  finishFeature(opts: {
    repo: string;
    branch: string;
    base?: string;
    spec?: string;
    runTests: (dir: string) => boolean;
    measure: (opts: {
      repo: string;
      branch: string;
      worktree: string;
      base: string;
    }) => { summary: unknown; commits: number };
    today?: string;
    log?: (line: string) => void;
    gate?: (dir: string) => boolean | Promise<boolean>;
  }): Promise<{
    removed: string[];
    row: string;
    worktree: string;
    spec: string;
  }>;
};
const { writeSpecAssociation, associationPath } = createRequire(__filename)(
  path.join(REPO, "harness/lib/featureSpec.js"),
) as {
  writeSpecAssociation(worktree: string, spec: string): string;
  associationPath(worktree: string): string;
};
const SPEC = "specs/001-demo";

const IDENTITY = {
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.test",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.test",
};
const ENV = { ...process.env, ...IDENTITY };
const savedEnv = { ...process.env };
// finishFeature commits through the real git; give it an identity without touching any git config
beforeAll(() => Object.assign(process.env, IDENTITY));
afterAll(() => {
  for (const key of Object.keys(IDENTITY))
    if (savedEnv[key] === undefined) delete process.env[key];
  Object.assign(process.env, savedEnv);
});

let root: string;
let wt: string;

function git(args: string[], cwd = root): string {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", env: ENV });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
}

function write(dir: string, rel: string, text: string): void {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), text);
}

const SUMMARY = {
  sessions: 1,
  usd: 1.25,
  tokens: {
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
  },
  activeMinutes: 12,
};
const measure = () => ({ summary: SUMMARY, commits: 1 });

beforeEach(() => {
  root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "finish-feature-")),
  );
  git(["init", "-q", "-b", "develop"]);
  write(root, ".gitignore", ".wt/\n");
  write(root, `${SPEC}/spec.md`, "# Feature Specification: demo\n");
  git(["add", "."]);
  git(["commit", "-q", "-m", "base"]);
  wt = path.join(root, ".wt", "x");
  git(["worktree", "add", "-q", "-b", "feat/x", wt, "develop"]);
  write(wt, "feature.txt", "feature");
  write(wt, "harness/state/branches/feat-x.md", "## Done\n");
  git(["add", "."], wt);
  git(["commit", "-q", "-m", "feature"], wt);
  writeSpecAssociation(wt, SPEC);
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function advanceDevelop(): void {
  write(root, "base.txt", "base");
  git(["add", "base.txt"]);
  git(["commit", "-q", "-m", "advance develop"]);
}

describe("finishFeature", () => {
  it("records the cost, merges, tests on the base and removes the worktree", async () => {
    advanceDevelop();
    const tested: string[] = [];
    const result = await finishFeature({
      repo: root,
      branch: "feat/x",
      runTests: (dir) => (tested.push(dir), true),
      measure,
      today: "2026-11-14",
    });

    expect(tested).toEqual([root]);
    expect(fs.readFileSync(path.join(root, "feature.txt"), "utf8")).toBe(
      "feature",
    );
    const cost = fs.readFileSync(path.join(root, SPEC, "cost.md"), "utf8");
    expect(cost).toContain("# Cost per run — specs/001-demo");
    expect(cost).toContain("| 2026-11-14 | `feat/x` | 1 | 1 | $1.25 | 12 |");
    expect(
      fs.existsSync(path.join(root, "harness/state/branches/feat-x.md")),
    ).toBe(false);
    expect(fs.existsSync(path.join(root, "harness/state/COSTS.md"))).toBe(
      false,
    );
    expect(fs.existsSync(wt)).toBe(false);
    expect(git(["branch", "--format=%(refname:short)"])).not.toContain(
      "feat/x",
    );
    expect(result.removed).toEqual(["feat/x"]);
    expect(git(["status", "--porcelain"])).toBe("");
  });

  it("fast-forwards the base when no checkout has it", async () => {
    git(["switch", "-q", "--detach"]);
    const tested: string[] = [];
    await finishFeature({
      repo: root,
      branch: "feat/x",
      runTests: (dir) => (tested.push(dir), true),
      measure,
      today: "2026-11-14",
    });
    expect(tested).toEqual([]);
    expect(git(["show", "develop:feature.txt"])).toBe("feature");
    expect(git(["show", "develop:specs/001-demo/cost.md"])).toContain(
      "| 2026-11-14 | `feat/x` | 1 | 1 | $1.25 | 12 |",
    );
    expect(git(["ls-tree", "-r", "--name-only", "develop"])).not.toContain(
      "harness/state/branches/feat-x.md",
    );
    expect(fs.existsSync(wt)).toBe(false);
    expect(git(["branch", "--format=%(refname:short)"])).not.toContain(
      "feat/x",
    );
  });

  it("skips the duplicate test run when the merge is a fast-forward", async () => {
    const tested: string[] = [];
    const result = await finishFeature({
      repo: root,
      branch: "feat/x",
      runTests: (dir) => (tested.push(dir), true),
      measure,
      today: "2026-11-14",
    });
    expect(tested).toEqual([]);
    expect(fs.readFileSync(path.join(root, "feature.txt"), "utf8")).toBe(
      "feature",
    );
    expect(result.removed).toEqual(["feat/x"]);
    expect(git(["status", "--porcelain"])).toBe("");
  });

  it("keeps another spec's cost row when develop gained it after the branch started", async () => {
    write(
      root,
      "specs/002-other/cost.md",
      "# Cost per run — specs/002-other\n\n| 2026-11-13 | `other` | 1 | 1 | $0.50 | 2 | 0.0k / 0.0k / 0.0k / 0.1k |\n",
    );
    git(["add", "specs/002-other"]);
    git(["commit", "-q", "-m", "other feature cost"]);

    const result = await finishFeature({
      repo: root,
      branch: "feat/x",
      runTests: () => true,
      measure,
      today: "2026-11-14",
    });

    const own = fs.readFileSync(path.join(root, SPEC, "cost.md"), "utf8");
    expect(own).toContain("| 2026-11-14 | `feat/x` | 1 | 1 | $1.25 | 12 |");
    const other = fs.readFileSync(
      path.join(root, "specs/002-other/cost.md"),
      "utf8",
    );
    expect(other).toContain("`other`");
    expect(other).not.toContain("`feat/x`");
    expect(result).toMatchObject({ removed: ["feat/x"], spec: SPEC });
    expect(git(["status", "--porcelain"])).toBe("");
  });

  it("names the conflicted files and base status when the merge fails (spec 209)", async () => {
    write(wt, "shared.txt", "feature\n");
    git(["add", "shared.txt"], wt);
    git(["commit", "-q", "-m", "feature side"], wt);
    write(root, "shared.txt", "base\n");
    git(["add", "shared.txt"]);
    git(["commit", "-q", "-m", "base side"]);

    let message = "";
    try {
      await finishFeature({
        repo: root,
        branch: "feat/x",
        runTests: () => true,
        measure,
        today: "2026-11-14",
      });
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
    }
    expect(message).toMatch(/the merge was aborted/);
    expect(message).toMatch(/Conflicted files:\s*\n\s*shared\.txt/);
    expect(message).toMatch(/Base status:/);
    // The failed merge was aborted, leaving the base checkout clean.
    expect(git(["status", "--porcelain"])).toBe("");
  });

  it("refuses a branch without an associated spec and names the fix", async () => {
    fs.rmSync(associationPath(wt));
    await expect(
      finishFeature({
        repo: root,
        branch: "feat/x",
        runTests: () => true,
        measure,
      }),
    ).rejects.toThrow(/No spec is associated with feat\/x[\s\S]*--spec/);
    expect(fs.existsSync(path.join(root, "feature.txt"))).toBe(false);
    expect(fs.existsSync(wt)).toBe(true);
  });

  it("accepts an explicit spec override when the worktree has no association", async () => {
    fs.rmSync(associationPath(wt));
    const result = await finishFeature({
      repo: root,
      branch: "feat/x",
      spec: SPEC,
      runTests: () => true,
      measure,
      today: "2026-11-14",
    });
    expect(result.spec).toBe(SPEC);
    expect(fs.readFileSync(path.join(root, SPEC, "cost.md"), "utf8")).toContain(
      "| 2026-11-14 | `feat/x` | 1 | 1 | $1.25 | 12 |",
    );
  });

  it("refuses to merge when the base checkout has uncommitted tracked changes", async () => {
    write(root, `${SPEC}/spec.md`, "local edit");
    await expect(
      finishFeature({
        repo: root,
        branch: "feat/x",
        runTests: () => true,
        measure,
      }),
    ).rejects.toThrow(/develop.*uncommitted/);
    expect(fs.existsSync(path.join(root, "feature.txt"))).toBe(false);
    expect(fs.existsSync(wt)).toBe(true);
  });

  it("refuses when the feature worktree has changes", async () => {
    write(wt, "stray.txt", "x");
    await expect(
      finishFeature({
        repo: root,
        branch: "feat/x",
        runTests: () => true,
        measure,
      }),
    ).rejects.toThrow(/feat\/x.*changes/);
    expect(fs.existsSync(path.join(root, "feature.txt"))).toBe(false);
  });

  it("keeps a worktree locked for another reason", async () => {
    git(["worktree", "lock", "--reason", "owner is testing", wt]);
    await finishFeature({
      repo: root,
      branch: "feat/x",
      runTests: () => true,
      measure,
    });
    expect(fs.existsSync(wt)).toBe(true);
  });

  it("reports a clear recovery error when the spec is missing after the merge", async () => {
    git(["rm", "-q", "-r", SPEC]);
    git(["commit", "-q", "-m", "remove demo spec"]);
    await expect(
      finishFeature({
        repo: root,
        branch: "feat/x",
        runTests: () => true,
        measure,
      }),
    ).rejects.toThrow(
      /Merged feat\/x into develop, but recording the cost row/,
    );
    expect(fs.existsSync(path.join(root, "feature.txt"))).toBe(true);
    expect(fs.existsSync(wt)).toBe(true);
  });

  it("runs the gate in the feature worktree before merging and stops when it fails", async () => {
    const gated: string[] = [];
    await expect(
      finishFeature({
        repo: root,
        branch: "feat/x",
        runTests: () => true,
        measure,
        gate: (dir) => (gated.push(dir), false),
      }),
    ).rejects.toThrow(/gate failed/);
    expect(gated).toEqual([wt]);
    expect(fs.existsSync(path.join(root, "feature.txt"))).toBe(false);
  });

  it("keeps a cwd-locked worktree registered and logs why instead of removing it", async () => {
    const logs: string[] = [];
    const child = spawn(
      process.execPath,
      ["-e", "setTimeout(() => {}, 30000)"],
      { cwd: wt, stdio: "ignore" },
    );
    await new Promise<void>((resolve, reject) => {
      child.once("spawn", () => resolve());
      child.once("error", reject);
    });
    let result:
      | { removed: string[]; row: string; worktree: string; spec: string }
      | undefined;
    try {
      result = await finishFeature({
        repo: root,
        branch: "feat/x",
        runTests: () => true,
        measure,
        today: "2026-11-14",
        log: (line) => logs.push(line),
      });
    } finally {
      child.kill();
      await new Promise<void>((resolve) => child.once("exit", () => resolve()));
    }
    if (process.platform === "win32") {
      expect(result?.removed).toEqual([]);
      expect(logs.join("\n")).toMatch(
        /Worktree for feat\/x kept: remove failed: directory is in use/,
      );
      expect(logs.join("\n")).not.toContain("No worktree was finished.");
      expect(fs.existsSync(wt)).toBe(true);
      expect(git(["worktree", "list", "--porcelain"])).toContain(
        wt.replace(/\\/g, "/"),
      );
      expect(
        git(["branch", "--format=%(refname:short)"]).split("\n"),
      ).toContain("feat/x");
    } else {
      expect(result?.removed).toEqual(["feat/x"]);
      expect(fs.existsSync(wt)).toBe(false);
    }
  }, 15000);

  it("keeps the worktree and reports when the tests fail after the merge", async () => {
    advanceDevelop();
    await expect(
      finishFeature({
        repo: root,
        branch: "feat/x",
        runTests: () => false,
        measure,
      }),
    ).rejects.toThrow(/tests failed/);
    expect(fs.existsSync(path.join(root, "feature.txt"))).toBe(true);
    expect(fs.existsSync(wt)).toBe(true);
  });
});
