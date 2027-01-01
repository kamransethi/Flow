/** @jest-environment node */
/**
 * Spec 279: `lint:review` requires a review.md metadata block covering the
 * branch diff when changed files touch a mandatory review trigger path.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const check = createRequire(__filename)(
  path.join(REPO, "harness/checks/lint-review.js"),
) as {
  lintReview(
    root: string,
    opts?: { base?: string },
  ): { checked: number; problems: string[] };
};
const policy = createRequire(__filename)(
  path.join(REPO, "harness/lib/reviewPolicy.js"),
) as {
  isMandatoryTrigger(file: string): boolean;
  parseReviewBlocks(text: string): Array<Record<string, string>>;
  requiresReview(files: string[]): boolean;
  validateReviewBlock(
    block: Record<string, string>,
    opts: {
      mergeBase: string;
      headIsAncestor: boolean;
      changedAfterHead: string[];
    },
  ): { ok: boolean; problems: string[] };
};

const IDENTITY = {
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.test",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.test",
};
const ENV = { ...process.env, ...IDENTITY };
const savedEnv = { ...process.env };
beforeAll(() => Object.assign(process.env, IDENTITY));
afterAll(() => {
  for (const key of Object.keys(IDENTITY))
    if (savedEnv[key] === undefined) delete process.env[key];
  Object.assign(process.env, savedEnv);
});

let root = "";

function git(cwd: string, args: string[]): string {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", env: ENV });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
}

function write(dir: string, rel: string, text: string): void {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), text);
}

function setupRepo(): void {
  root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "lint-review-")),
  );
  git(root, ["init", "-q", "-b", "develop"]);
  write(root, "README.md", "# Demo\n");
  git(root, ["add", "."]);
  git(root, ["commit", "-q", "-m", "base"]);
  git(root, ["checkout", "-q", "-b", "feat/x"]);
}

function commit(rel: string, text: string, message = "change"): string {
  write(root, rel, text);
  git(root, ["add", rel]);
  git(root, ["commit", "-q", "-m", message]);
  return git(root, ["rev-parse", "HEAD"]);
}

function reviewText(overrides: Record<string, string> = {}): string {
  const base = overrides.Base ?? git(root, ["rev-parse", "develop"]);
  const head = overrides.Head ?? git(root, ["rev-parse", "HEAD"]);
  return [
    "# Review",
    "",
    `- **Base**: ${base}`,
    `- **Head**: ${head}`,
    `- **Reviewer**: flow-reviewer (ses_test)`,
    `- **Model**: openrouter/~z-ai/glm-flash-latest`,
    `- **Verdict**: ${overrides.Verdict ?? "pass"}`,
    ...(overrides["Owner disposition"]
      ? [`- **Owner disposition**: ${overrides["Owner disposition"]}`]
      : []),
    "",
    "## Findings",
    "",
    "- None.",
    "",
  ].join("\n");
}

afterEach(() => {
  if (root) fs.rmSync(root, { recursive: true, force: true });
  root = "";
});

describe("reviewPolicy", () => {
  it("matches mandatory trigger paths and ignores ordinary paths", () => {
    expect(policy.isMandatoryTrigger("src/shared/x.ts")).toBe(true);
    expect(policy.isMandatoryTrigger("harness\\lib\\x.js")).toBe(true);
    expect(policy.isMandatoryTrigger(".opencode/agents/flow-reviewer.md")).toBe(
      true,
    );
    expect(policy.isMandatoryTrigger("src/editor/webviewShell.ts")).toBe(true);
    expect(policy.isMandatoryTrigger("src/webview/editor.ts")).toBe(false);
    expect(policy.isMandatoryTrigger("specs/279-review-harness/spec.md")).toBe(
      false,
    );
    expect(policy.requiresReview(["docs/x.md"])).toBe(false);
    expect(policy.requiresReview(["docs/x.md", "harness/lib/x.js"])).toBe(true);
  });

  it("parses multiple metadata blocks and validates coverage", () => {
    const text = [
      "- **Base**: aaaaaaa",
      "- **Head**: bbbbbbb",
      "- **Reviewer**: r1",
      "- **Model**: m1",
      "- **Verdict**: pass",
      "",
      "## Phase 2",
      "",
      "- **Base**: ccccccc",
      "- **Head**: ddddddd",
      "- **Reviewer**: r2",
      "- **Model**: m2",
      "- **Verdict**: needs-changes",
      "- **Owner disposition**: defer low finding",
    ].join("\n");
    const blocks = policy.parseReviewBlocks(text);
    expect(blocks).toHaveLength(2);
    expect(blocks[1].ownerDisposition).toBe("defer low finding");
    expect(
      policy.validateReviewBlock(blocks[0], {
        mergeBase: `aaaaaaa${"1".repeat(33)}`,
        headIsAncestor: true,
        changedAfterHead: ["specs/279-review-harness/review.md"],
      }),
    ).toEqual({ ok: true, problems: [] });
    expect(
      policy.validateReviewBlock(blocks[1], {
        mergeBase: `ccccccc${"1".repeat(33)}`,
        headIsAncestor: true,
        changedAfterHead: ["harness/lib/x.js"],
      }).ok,
    ).toBe(false);
  });
});

describe("lintReview", () => {
  it("passes when no mandatory trigger path changed", () => {
    setupRepo();
    commit("docs/note.md", "hello\n");
    expect(check.lintReview(root)).toEqual({ checked: 0, problems: [] });
  });

  it("fails on a trigger path without a review artifact", () => {
    setupRepo();
    commit("harness/lib/foo.js", "module.exports = 1;\n");
    const result = check.lintReview(root);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toMatch(/no specs\/\*\/review\.md exists/);
  });

  it("fails on an untracked trigger file", () => {
    setupRepo();
    write(root, "harness/lib/untracked.js", "module.exports = 1;\n");
    expect(check.lintReview(root).problems.join("\n")).toMatch(
      /no specs\/\*\/review\.md exists/,
    );
  });

  it("passes with a valid metadata block covering HEAD", () => {
    setupRepo();
    commit("harness/lib/foo.js", "module.exports = 1;\n");
    write(root, "specs/279-demo/review.md", reviewText());
    expect(check.lintReview(root)).toEqual({ checked: 1, problems: [] });
  });

  it("accepts a 7-character Base prefix of the merge-base", () => {
    setupRepo();
    commit("harness/lib/foo.js", "module.exports = 1;\n");
    const base = git(root, ["rev-parse", "develop"]).slice(0, 7);
    write(root, "specs/279-demo/review.md", reviewText({ Base: base }));
    expect(check.lintReview(root)).toEqual({ checked: 1, problems: [] });
  });

  it("fails when code changed after the reviewed Head", () => {
    setupRepo();
    const head = commit("harness/lib/foo.js", "module.exports = 1;\n");
    write(root, "specs/279-demo/review.md", reviewText({ Head: head }));
    commit("harness/lib/foo.js", "module.exports = 2;\n", "late change");
    const result = check.lintReview(root);
    expect(result.problems.join("\n")).toMatch(
      /code changed after reviewed Head/,
    );
  });

  it("fails when uncommitted code changed after the reviewed Head", () => {
    setupRepo();
    const head = commit("harness/lib/foo.js", "module.exports = 1;\n");
    write(root, "specs/279-demo/review.md", reviewText({ Head: head }));
    write(root, "harness/lib/foo.js", "module.exports = 2;\n");
    expect(check.lintReview(root).problems.join("\n")).toMatch(
      /code changed after reviewed Head/,
    );
  });

  it("fails when Head is not an ancestor of the current HEAD", () => {
    setupRepo();
    commit("harness/lib/foo.js", "module.exports = 1;\n");
    write(
      root,
      "specs/279-demo/review.md",
      reviewText({ Head: "f".repeat(40) }),
    );
    expect(check.lintReview(root).problems.join("\n")).toMatch(
      /is not an ancestor of the current HEAD/,
    );
  });

  it("fails when the base ref cannot be resolved", () => {
    setupRepo();
    commit("harness/lib/foo.js", "module.exports = 1;\n");
    expect(
      check.lintReview(root, { base: "missing-base" }).problems.join("\n"),
    ).toMatch(/base ref "missing-base" not found/);
  });

  it("allows specs and harness/state changes after the reviewed Head", () => {
    setupRepo();
    const head = commit("harness/lib/foo.js", "module.exports = 1;\n");
    write(root, "specs/279-demo/review.md", reviewText({ Head: head }));
    commit("specs/279-demo/tasks.md", "- [x] T001\n", "task check");
    commit("harness/state/handoffs/2027-01-01-x.md", "done\n", "handoff");
    expect(check.lintReview(root)).toEqual({ checked: 1, problems: [] });
  });

  it("fails on a wrong Base", () => {
    setupRepo();
    commit("harness/lib/foo.js", "module.exports = 1;\n");
    write(root, "specs/279-demo/review.md", reviewText({ Base: "0000000" }));
    const result = check.lintReview(root);
    expect(result.problems.join("\n")).toMatch(/does not match merge-base/);
  });

  it("requires an Owner disposition for needs-changes", () => {
    setupRepo();
    commit("harness/lib/foo.js", "module.exports = 1;\n");
    write(
      root,
      "specs/279-demo/review.md",
      reviewText({ Verdict: "needs-changes" }),
    );
    expect(check.lintReview(root).problems.join("\n")).toMatch(
      /needs-changes requires an Owner disposition/,
    );
    write(
      root,
      "specs/279-demo/review.md",
      reviewText({
        Verdict: "needs-changes",
        "Owner disposition": "defer low finding",
      }),
    );
    expect(check.lintReview(root)).toEqual({ checked: 1, problems: [] });
  });

  it("accepts a later valid block after an earlier stale one", () => {
    setupRepo();
    const first = commit("harness/lib/foo.js", "module.exports = 1;\n");
    const second = commit("harness/lib/foo.js", "module.exports = 2;\n");
    write(
      root,
      "specs/279-demo/review.md",
      `${reviewText({ Head: first })}\n## Phase 2\n\n${reviewText({ Head: second })}`,
    );
    expect(check.lintReview(root)).toEqual({ checked: 1, problems: [] });
  });

  it("fails when review.md has no metadata block", () => {
    setupRepo();
    commit("harness/lib/foo.js", "module.exports = 1;\n");
    write(root, "specs/279-demo/review.md", "# Review\n\nLooks fine.\n");
    expect(check.lintReview(root).problems.join("\n")).toMatch(
      /has no metadata block/,
    );
  });
});
