/** @jest-environment node */
/**
 * ADR 0019: `node harness/bin/session-start.js` prints the session state an agent
 * reads first: harness/state/STATE.md, the branch's notes in
 * harness/state/branches/<slug>.md and the worktree cleanup plan.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const SCRIPT = path.join(REPO, "harness/bin/session-start.js");
const lib = createRequire(__filename)(
  path.join(REPO, "harness/lib/sessionState.js"),
) as {
  branchSlug(branch: string): string;
  compareFragmentNames(a: string, b: string): number;
  buildSessionContext(input: {
    branch: string;
    worktree: string;
    state: string | null;
    branchNotes: string | null;
    plan: Array<{
      isMain: boolean;
      branch: string | null;
      action: string;
      reason: string;
      path: string;
    }>;
    removed?: Array<{ branch: string; path: string }>;
    handoffs?: Array<{ name: string; summary: string }>;
    feedback?: Array<{ name: string; row: string }> | null;
    scriptNames?: string[];
    sync?: { ahead: number; behind: number; dirty: number } | null;
    reviewerModelStatus?: string | null;
  }): string;
};

describe("session start", () => {
  it("names branch notes after the branch with slashes flattened", () => {
    expect(lib.branchSlug("feat/harness-state-cost")).toBe(
      "feat-harness-state-cost",
    );
  });

  it("puts the state, the branch notes and finished worktrees in the context", () => {
    const text = lib.buildSessionContext({
      branch: "feat/x",
      worktree: "/r/.opencode/worktrees/x",
      state: "# State\n\n## Next\n\n- ship it\n",
      branchNotes: "## Done\n\n- step 1\n",
      plan: [
        {
          isMain: true,
          branch: "develop",
          action: "keep",
          reason: "main checkout",
          path: "/r",
        },
        {
          isMain: false,
          branch: "feat/old",
          action: "remove",
          reason: "merged and clean",
          path: "/r/.opencode/worktrees/old",
        },
      ],
    });
    expect(text).toContain("Branch: feat/x");
    expect(text).toContain("- ship it");
    expect(text).toContain("harness/state/branches/feat-x.md");
    expect(text).toContain("- step 1");
    expect(text).toMatch(
      /feat\/old.*node harness\/bin\/clean-worktrees\.js --apply/s,
    );
  });

  it("warns on ahead/behind/dirty sync state and stays silent when current (spec 243)", () => {
    const base = {
      branch: "develop",
      worktree: "/r",
      state: "# State\n",
      branchNotes: null,
      plan: [],
    };
    const stale = lib.buildSessionContext({
      ...base,
      sync: { ahead: 1, behind: 3, dirty: 2 },
    });
    expect(stale).toContain(
      "SYNC WARNING: 3 behind origin/develop, 1 ahead of origin/develop, 2 dirty file(s)",
    );
    const current = lib.buildSessionContext({
      ...base,
      sync: { ahead: 0, behind: 0, dirty: 0 },
    });
    expect(current).not.toContain("SYNC WARNING");
    const unknown = lib.buildSessionContext({ ...base, sync: null });
    expect(unknown).not.toContain("SYNC WARNING");
  });

  it("shows the reviewer model status line when provided (spec 279)", () => {
    const text = lib.buildSessionContext({
      branch: "feat/x",
      worktree: "/r",
      state: "# State\n",
      branchNotes: null,
      plan: [],
      reviewerModelStatus:
        "REVIEWER MODEL WARNING: unavailable: openrouter/~z-ai/glm-flash-latest. Run npm run check:review-model and fix the provider/model before dispatching a reviewer.",
    });
    expect(text).toContain("REVIEWER MODEL WARNING: unavailable:");
  });

  it("reports the finished worktrees it removed at session start", () => {
    const text = lib.buildSessionContext({
      branch: "develop",
      worktree: "/r",
      state: "# State\n",
      branchNotes: null,
      plan: [],
      removed: [{ branch: "feat/done", path: "/r/.opencode/worktrees/done" }],
    });
    expect(text).toMatch(/Removed finished worktrees[\s\S]*feat\/done/);
    expect(text).not.toContain("clean-worktrees.js --apply");
  });

  it("says when a branch has no notes yet and nothing is finished", () => {
    const text = lib.buildSessionContext({
      branch: "feat/y",
      worktree: "/r",
      state: null,
      branchNotes: null,
      plan: [],
    });
    expect(text).toContain("harness/state/STATE.md is missing");
    expect(text).toContain("No notes yet");
    expect(text).not.toContain("clean-worktrees.js --apply");
  });

  it("orders fragment files numerically for -2/-10 collision suffixes (spec 209)", () => {
    const names = [
      "2026-12-22-foo-10.md",
      "2026-12-22-foo.md",
      "2026-12-22-bar-2.md",
      "2026-12-22-foo-2.md",
      "2026-12-22-bar.md",
    ];
    expect([...names].sort(lib.compareFragmentNames)).toEqual([
      "2026-12-22-bar.md",
      "2026-12-22-bar-2.md",
      "2026-12-22-foo.md",
      "2026-12-22-foo-2.md",
      "2026-12-22-foo-10.md",
    ]);
  });

  it("prints the three most recent handoffs after STATE.md with names and summaries (spec 209)", () => {
    const text = lib.buildSessionContext({
      branch: "develop",
      worktree: "/r",
      state: "# State\n\n## Now\n\n- live\n",
      branchNotes: null,
      handoffs: [
        { name: "2026-12-20-old.md", summary: "oldest summary" },
        { name: "2026-12-21-a.md", summary: "first recent" },
        { name: "2026-12-21-b.md", summary: "second recent" },
        { name: "2026-12-22-c.md", summary: "third recent" },
      ],
      plan: [],
    });
    expect(text).toContain("## Recent handoffs (harness/state/handoffs/)");
    expect(text).toContain("- 2026-12-22-c.md: third recent");
    expect(text).toContain("- 2026-12-21-b.md: second recent");
    expect(text).toContain("- 2026-12-21-a.md: first recent");
    expect(text).not.toContain("oldest summary");
    expect(text).toContain("1 older handoff fragments");
    // Handoffs come right after STATE.md, before the branch notes.
    expect(text.indexOf("## Recent handoffs")).toBeLessThan(
      text.indexOf("## Branch notes"),
    );
  });

  it("stays silent when there are no handoffs", () => {
    const text = lib.buildSessionContext({
      branch: "develop",
      worktree: "/r",
      state: "# State\n",
      branchNotes: null,
      plan: [],
    });
    expect(text).not.toContain("Recent handoffs");
  });

  const rows = [
    {
      name: "2026-12-20-a.md",
      row: "| 2026-12-20 | specs/a | `lint:docs` rejected a path | fix A |",
    },
    {
      name: "2026-12-21-b.md",
      row: "| 2026-12-21 | specs/b | `lint:docs` again, plus `acceptance:verify` reruns and localhost:4321 | fix B |",
    },
    {
      name: "2026-12-21-c.md",
      row: "| 2026-12-21 | specs/c | `acceptance:verify` reruns, localhost:4321 again | fix C |",
    },
    {
      name: "2026-12-21-d.md",
      row: "| 2026-12-21 | specs/d | unrelated prose with `test:harness` once | none |",
    },
  ];
  const scripts = ["lint:docs", "acceptance:verify", "test:harness"];

  it("prints the last three feedback fragments after the state, verbatim", () => {
    const text = lib.buildSessionContext({
      branch: "develop",
      worktree: "/r",
      state: "# State\n",
      branchNotes: null,
      plan: [],
      feedback: rows,
      scriptNames: scripts,
    });
    expect(text).toContain("## Harness feedback");
    expect(text).toContain("| 2026-12-21 | specs/b");
    expect(text).toContain("| 2026-12-21 | specs/c");
    expect(text).toContain("| 2026-12-21 | specs/d");
    expect(text).not.toContain("specs/a |");
  });

  it("lists check-ids repeated across fragments as graduation candidates and nothing else", () => {
    const text = lib.buildSessionContext({
      branch: "develop",
      worktree: "/r",
      state: "# State\n",
      branchNotes: null,
      plan: [],
      feedback: rows,
      scriptNames: scripts,
    });
    expect(text).toContain("- lint:docs — 2 rows");
    expect(text).toContain("- acceptance:verify — 2 rows");
    expect(text).not.toContain("test:harness — ");
    expect(text).not.toContain("- localhost:4321");
  });

  it("counts an id once per row, not per mention", () => {
    const text = lib.buildSessionContext({
      branch: "develop",
      worktree: "/r",
      state: "# State\n",
      branchNotes: null,
      plan: [],
      feedback: [
        {
          name: "1.md",
          row: "| 1 | specs/a | `lint:docs` and `lint:docs` again | fix |",
        },
        { name: "2.md", row: "| 2 | specs/b | `lint:docs` | fix |" },
      ],
      scriptNames: ["lint:docs"],
    });
    expect(text).toContain("- lint:docs — 2 rows");
  });

  it("notes a missing folder and stays silent for callers that pass nothing", () => {
    const missing = lib.buildSessionContext({
      branch: "develop",
      worktree: "/r",
      state: "# State\n",
      branchNotes: null,
      plan: [],
      feedback: null,
      scriptNames: scripts,
    });
    expect(missing).toContain("harness/state/feedback/ is missing.");

    const empty = lib.buildSessionContext({
      branch: "develop",
      worktree: "/r",
      state: "# State\n",
      branchNotes: null,
      plan: [],
      feedback: [],
      scriptNames: scripts,
    });
    expect(empty).toContain("harness/state/feedback/ has no rows yet.");

    const legacy = lib.buildSessionContext({
      branch: "develop",
      worktree: "/r",
      state: "# State\n",
      branchNotes: null,
      plan: [],
    });
    expect(legacy).not.toContain("## Harness feedback");
  });

  it("warns when STATE.md reaches 36 of its 40 lines and stays silent below", () => {
    const state = (n: number) =>
      Array.from({ length: n }, (_, i) => `line ${i + 1}`).join("\n") + "\n";
    const near = lib.buildSessionContext({
      branch: "develop",
      worktree: "/r",
      state: state(36),
      branchNotes: null,
      plan: [],
    });
    expect(near).toContain("STATE.md is 36/40 lines");
    const over = lib.buildSessionContext({
      branch: "develop",
      worktree: "/r",
      state: state(41),
      branchNotes: null,
      plan: [],
    });
    expect(over).toContain("STATE.md is 41/40 lines");
    const under = lib.buildSessionContext({
      branch: "develop",
      worktree: "/r",
      state: state(35),
      branchNotes: null,
      plan: [],
    });
    expect(under).not.toContain("STATE.md is ");
  });

  it("creates the gitignored tmp directory in the checkout it runs in (spec 209)", () => {
    const root = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "session-start-tmp-")),
    );
    const env = {
      ...process.env,
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@example.test",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@example.test",
    };
    const git = (args: string[]) =>
      spawnSync("git", args, { cwd: root, encoding: "utf8", env });
    try {
      git(["init", "-q", "-b", "develop"]);
      fs.writeFileSync(path.join(root, "README.md"), "# temp\n");
      git(["add", "."]);
      git(["commit", "-q", "-m", "base"]);
      expect(fs.existsSync(path.join(root, "tmp"))).toBe(false);
      const r = spawnSync(process.execPath, [SCRIPT, "--no-clean"], {
        cwd: root,
        encoding: "utf8",
        env,
      });
      expect(r.status).toBe(0);
      expect(fs.statSync(path.join(root, "tmp")).isDirectory()).toBe(true);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("clears repo tmp/ scratch at session start and leaves it with --no-clean", () => {
    const root = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "session-start-")),
    );
    const env = {
      ...process.env,
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@example.test",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@example.test",
    };
    const git = (args: string[]) =>
      spawnSync("git", args, { cwd: root, encoding: "utf8", env });
    try {
      git(["init", "-q", "-b", "develop"]);
      fs.writeFileSync(path.join(root, "README.md"), "# temp\n");
      fs.mkdirSync(path.join(root, "tmp", "waves"), { recursive: true });
      fs.writeFileSync(path.join(root, "tmp", "scratch.log"), "x");
      fs.writeFileSync(path.join(root, "tmp", "waves", "keep.log"), "x");
      fs.writeFileSync(path.join(root, "tmp", "wave-chain.lock"), "{}");
      git(["add", "."]);
      git(["commit", "-q", "-m", "base"]);

      const r = spawnSync(process.execPath, [SCRIPT], {
        cwd: root,
        encoding: "utf8",
        env,
      });
      expect(r.status).toBe(0);
      expect(fs.existsSync(path.join(root, "tmp", "scratch.log"))).toBe(false);
      expect(fs.existsSync(path.join(root, "tmp", "waves", "keep.log"))).toBe(
        true,
      );
      expect(fs.existsSync(path.join(root, "tmp", "wave-chain.lock"))).toBe(
        true,
      );

      fs.writeFileSync(path.join(root, "tmp", "again.log"), "x");
      const dry = spawnSync(process.execPath, [SCRIPT, "--no-clean"], {
        cwd: root,
        encoding: "utf8",
        env,
      });
      expect(dry.status).toBe(0);
      expect(fs.existsSync(path.join(root, "tmp", "again.log"))).toBe(true);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("reads the feedback folder in file-name order from the checkout (spec 209)", () => {
    const root = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "session-start-feedback-")),
    );
    const env = {
      ...process.env,
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@example.test",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@example.test",
    };
    const git = (args: string[]) =>
      spawnSync("git", args, { cwd: root, encoding: "utf8", env });
    try {
      git(["init", "-q", "-b", "develop"]);
      const handoffsDir = path.join(root, "harness", "state", "handoffs");
      fs.mkdirSync(handoffsDir, { recursive: true });
      fs.writeFileSync(
        path.join(handoffsDir, "2026-01-03-later.md"),
        "# 2026-01-03 — later\n\nShipped the demo fix.\n",
      );
      fs.writeFileSync(path.join(handoffsDir, "README.md"), "# Handoffs\n");
      const dir = path.join(root, "harness", "state", "feedback");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        path.join(dir, "2026-01-02-demo.md"),
        "| 2026-01-02 | specs/001-demo | friction one | fix one |\n",
      );
      fs.writeFileSync(
        path.join(dir, "2026-01-03-later.md"),
        "| 2026-01-03 | specs/001-demo | friction two | fix two |\n",
      );
      fs.writeFileSync(path.join(dir, "README.md"), "# Feedback\n");
      git(["add", "."]);
      git(["commit", "-q", "-m", "base"]);
      const r = spawnSync(process.execPath, [SCRIPT, "--no-clean"], {
        cwd: root,
        encoding: "utf8",
        env,
      });
      expect(r.status).toBe(0);
      expect(r.stdout).toContain("## Harness feedback");
      expect(r.stdout).toContain(
        "| 2026-01-02 | specs/001-demo | friction one | fix one |",
      );
      expect(r.stdout).toContain(
        "| 2026-01-03 | specs/001-demo | friction two | fix two |",
      );
      expect(r.stdout).toContain(
        "## Recent handoffs (harness/state/handoffs/)",
      );
      expect(r.stdout).toContain(
        "- 2026-01-03-later.md: Shipped the demo fix.",
      );
      expect(r.stdout).not.toContain("README");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
