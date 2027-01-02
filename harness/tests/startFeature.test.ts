/** @jest-environment node */
/**
 * ADR 0019: `node harness/bin/start-feature.js <name>` puts the worktree at
 * .opencode/worktrees/<name> on a branch made from develop (not from HEAD), and
 * rejects names that are not a single safe path segment.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const SCRIPT = path.join(REPO, "harness/bin/start-feature.js");
const { planStart } = createRequire(__filename)(SCRIPT) as {
  planStart(
    main: string,
    name: string,
    opts?: { branch?: string; base?: string },
  ): { path: string; branch: string; base: string };
};
const { readSpecAssociation } = createRequire(__filename)(
  path.join(REPO, "harness/lib/featureSpec.js"),
) as { readSpecAssociation(worktree: string): string | null };

const ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.test",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.test",
};

function git(cwd: string, args: string[]): string {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", env: ENV });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
}

describe("start-feature", () => {
  it("plans .opencode/worktrees/<name> from develop, branch defaulting to the name", () => {
    expect(planStart("/r", "fix-x")).toEqual({
      path: path.join("/r", ".opencode", "worktrees", "fix-x"),
      branch: "fix-x",
      base: "develop",
    });
    expect(planStart("/r", "fix-x", { branch: "fix/x" }).branch).toBe("fix/x");
  });

  it("rejects a name that is not one safe path segment", () => {
    expect(() => planStart("/r", "../escape")).toThrow(/not a valid/);
    expect(() => planStart("/r", "a/b")).toThrow(/not a valid/);
  });

  it("branches from develop even when another branch is checked out", () => {
    const root = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "start-feature-")),
    );
    try {
      git(root, ["init", "-q", "-b", "develop"]);
      fs.writeFileSync(path.join(root, "a.txt"), "a");
      git(root, ["add", "."]);
      git(root, ["commit", "-q", "-m", "base"]);
      git(root, ["switch", "-q", "-c", "other"]);
      fs.writeFileSync(path.join(root, "b.txt"), "b");
      git(root, ["add", "."]);
      git(root, ["commit", "-q", "-m", "other"]);

      const r = spawnSync(
        process.execPath,
        [SCRIPT, "feat-y", "--no-install"],
        { cwd: root, encoding: "utf8", env: ENV },
      );
      expect(r.status).toBe(0);
      const wt = path.join(root, ".opencode", "worktrees", "feat-y");
      expect(git(wt, ["branch", "--show-current"])).toBe("feat-y");
      expect(fs.existsSync(path.join(wt, "b.txt"))).toBe(false);
      // Fresh worktrees carry their gitignored scratch directory (spec 209).
      expect(fs.statSync(path.join(wt, "tmp")).isDirectory()).toBe(true);
      expect(r.stdout).toContain("cd ");
      expect(r.stdout).toContain("agent session Location");
      expect(r.stdout).toContain("does not move it");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("records the owning spec on the worktree by name inference or --spec", () => {
    const root = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "start-feature-spec-")),
    );
    try {
      git(root, ["init", "-q", "-b", "develop"]);
      fs.mkdirSync(path.join(root, "specs", "001-feat-y"), { recursive: true });
      fs.writeFileSync(
        path.join(root, "specs", "001-feat-y", "spec.md"),
        "# Spec\n",
      );
      git(root, ["add", "."]);
      git(root, ["commit", "-q", "-m", "base"]);

      const inferred = spawnSync(
        process.execPath,
        [SCRIPT, "feat-y", "--no-install"],
        { cwd: root, encoding: "utf8", env: ENV },
      );
      expect(inferred.status).toBe(0);
      expect(inferred.stdout).toContain("Spec: specs/001-feat-y");
      const wt = path.join(root, ".opencode", "worktrees", "feat-y");
      expect(readSpecAssociation(wt)).toBe("specs/001-feat-y");

      const explicit = spawnSync(
        process.execPath,
        [SCRIPT, "other-name", "--spec", "specs/001-feat-y", "--no-install"],
        { cwd: root, encoding: "utf8", env: ENV },
      );
      expect(explicit.status).toBe(0);
      const other = path.join(root, ".opencode", "worktrees", "other-name");
      expect(readSpecAssociation(other)).toBe("specs/001-feat-y");

      const bad = spawnSync(
        process.execPath,
        [SCRIPT, "bad-spec", "--spec", "specs/999-missing", "--no-install"],
        { cwd: root, encoding: "utf8", env: ENV },
      );
      expect(bad.status).toBe(1);
      expect(
        fs.existsSync(path.join(root, ".opencode", "worktrees", "bad-spec")),
      ).toBe(false);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("links main node_modules by default when package-lock matches", () => {
    const root = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "start-feature-default-")),
    );
    try {
      git(root, ["init", "-q", "-b", "develop"]);
      fs.writeFileSync(path.join(root, "a.txt"), "a");
      fs.writeFileSync(
        path.join(root, "package-lock.json"),
        '{"lockfileVersion":3}',
      );
      git(root, ["add", "."]);
      git(root, ["commit", "-q", "-m", "base"]);
      const mainModules = path.join(root, "node_modules", "pkg");
      fs.mkdirSync(mainModules, { recursive: true });
      fs.writeFileSync(path.join(mainModules, "x.js"), "keep");

      const r = spawnSync(process.execPath, [SCRIPT, "feat-default"], {
        cwd: root,
        encoding: "utf8",
        env: ENV,
      });
      expect(r.status).toBe(0);
      const linked = path.join(
        root,
        ".opencode",
        "worktrees",
        "feat-default",
        "node_modules",
        "pkg",
        "x.js",
      );
      expect(fs.readFileSync(linked, "utf8")).toBe("keep");
      expect(r.stdout).toContain("Dependencies linked");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("links node_modules when package-lock differs only by line endings", () => {
    const root = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "start-feature-crlf-")),
    );
    try {
      git(root, ["init", "-q", "-b", "develop"]);
      fs.writeFileSync(path.join(root, "a.txt"), "a");
      fs.writeFileSync(
        path.join(root, "package-lock.json"),
        '{"lockfileVersion":3}\n',
      );
      git(root, ["add", "."]);
      git(root, ["commit", "-q", "-m", "base"]);
      git(root, ["config", "core.autocrlf", "true"]);
      const mainModules = path.join(root, "node_modules", "pkg");
      fs.mkdirSync(mainModules, { recursive: true });
      fs.writeFileSync(path.join(mainModules, "x.js"), "keep");

      const r = spawnSync(process.execPath, [SCRIPT, "feat-crlf"], {
        cwd: root,
        encoding: "utf8",
        env: ENV,
      });
      expect(r.status).toBe(0);
      const linked = path.join(
        root,
        ".opencode",
        "worktrees",
        "feat-crlf",
        "node_modules",
        "pkg",
        "x.js",
      );
      expect(fs.readFileSync(linked, "utf8")).toBe("keep");
      expect(r.stdout).toContain("Dependencies linked");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("links the main checkout's node_modules instead of installing with --reuse-deps", () => {
    const root = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "start-feature-reuse-")),
    );
    try {
      git(root, ["init", "-q", "-b", "develop"]);
      fs.writeFileSync(path.join(root, "a.txt"), "a");
      git(root, ["add", "."]);
      git(root, ["commit", "-q", "-m", "base"]);
      const mainModules = path.join(root, "node_modules", "pkg");
      fs.mkdirSync(mainModules, { recursive: true });
      fs.writeFileSync(path.join(mainModules, "x.js"), "keep");

      const r = spawnSync(
        process.execPath,
        [SCRIPT, "feat-z", "--reuse-deps"],
        { cwd: root, encoding: "utf8", env: ENV },
      );
      expect(r.status).toBe(0);
      const linked = path.join(
        root,
        ".opencode",
        "worktrees",
        "feat-z",
        "node_modules",
        "pkg",
        "x.js",
      );
      expect(fs.readFileSync(linked, "utf8")).toBe("keep");
      expect(r.stdout).toContain("Dependencies linked");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
