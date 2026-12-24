/** @jest-environment node */
/**
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const lib = createRequire(__filename)(
  path.join(REPO, "harness/lib/gate.js"),
) as {
  STEPS: string[];
  stepsFor(worktree: string, base?: string): string[];
  tierFor(worktree: string, base?: string): string;
  stampPath(worktree: string): string;
  gatePassed(worktree: string, required?: string[]): boolean;
  stampRefusal(worktree: string): string;
  runGate(
    worktree: string,
    opts: {
      run: (script: string, out: number) => number | null;
      steps?: string[];
      log?: (line: string) => void;
    },
  ): {
    ok: boolean;
    failed: string | null;
    stamped: boolean;
    log: string;
    results: Array<{ script: string; ok: boolean; ms: number }>;
  };
};
const validation = createRequire(__filename)(
  path.join(REPO, "harness/lib/validation.js"),
) as {
  loadManifest(): { always: string[]; documentation: { levels: string[] } };
};
const binGate = createRequire(__filename)(
  path.join(REPO, "harness/bin/gate.js"),
) as {
  gate(
    worktree: string,
    opts?: {
      base?: string;
      log?: (line: string) => void;
      gatePassed?: () => boolean;
      runGate?: () => {
        ok: boolean;
        failed: string | null;
        stamped: boolean;
        log: string;
        results: unknown[];
      };
    },
  ): boolean;
};

const ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.test",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.test",
};
let root: string;

function git(args: string[]): void {
  const r = spawnSync("git", args, { cwd: root, encoding: "utf8", env: ENV });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
}

function commit(file: string): void {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), file);
  git(["add", file]);
  git(["commit", "-q", "-m", file]);
}

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "gate-")));
  git(["init", "-q", "-b", "develop"]);
  commit("a.txt");
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe("gate", () => {
  it("requires the manifest's always levels, build first", () => {
    const steps = validation.loadManifest().always;
    expect(lib.STEPS).toEqual(steps);
    expect(lib.STEPS[0]).toBe("build:debug");
    expect(lib.STEPS).toEqual(
      expect.arrayContaining([
        "lint:all",
        "test",
        "test:playwright:smoke",
        "test:e2e:smoke",
      ]),
    );
  });

  it("runs every step in order, records results and stamps the clean HEAD", () => {
    const ran: string[] = [];
    const lines: string[] = [];
    const result = lib.runGate(root, {
      run: (s) => (ran.push(s), 0),
      log: (line) => lines.push(line),
    });
    expect(ran).toEqual(lib.STEPS);
    expect(result.results.map((r) => r.script)).toEqual(lib.STEPS);
    expect(result.results.every((r) => r.ok && r.ms >= 0)).toBe(true);
    expect(result).toMatchObject({ ok: true, stamped: true });
    expect(lines.some((l) => l.includes("passed build:debug"))).toBe(true);
    expect(lib.gatePassed(root)).toBe(true);
  });

  it("stops at the first failing step and stamps nothing", () => {
    const ran: string[] = [];
    const result = lib.runGate(root, {
      run: (s) => (ran.push(s), ran.length === 1 ? 1 : 0),
    });
    expect(ran).toEqual([lib.STEPS[0]]);
    expect(result.results).toEqual([
      expect.objectContaining({ script: lib.STEPS[0], ok: false }),
    ]);
    expect(result).toMatchObject({ ok: false, failed: lib.STEPS[0] });
    expect(lib.gatePassed(root)).toBe(false);
  });

  it("does not accept a stamp that skipped a required level", () => {
    lib.runGate(root, { run: () => 0, steps: [lib.STEPS[0]] });
    expect(lib.gatePassed(root, [lib.STEPS[0]])).toBe(true);
    expect(lib.gatePassed(root, [lib.STEPS[0], "test"])).toBe(false);
    expect(lib.gatePassed(root)).toBe(false);
  });

  it("needs the gate again after a new commit or an uncommitted edit", () => {
    lib.runGate(root, { run: () => 0 });
    fs.writeFileSync(path.join(root, "a.txt"), "edited");
    expect(lib.gatePassed(root)).toBe(false);
    git(["add", "a.txt"]);
    git(["commit", "-q", "-m", "edit"]);
    expect(lib.gatePassed(root)).toBe(false);
  });

  it("does not stamp a dirty tree even when the steps pass", () => {
    fs.writeFileSync(path.join(root, "b.txt"), "b");
    expect(lib.runGate(root, { run: () => 0 })).toMatchObject({
      ok: true,
      stamped: false,
    });
    // The refusal names the offending entries so the agent can remove them (spec 209).
    const refusal = lib.stampRefusal(root);
    expect(refusal).toContain("nothing was stamped");
    expect(refusal).toContain("?? b.txt");

    const lines: string[] = [];
    binGate.gate(root, {
      log: (line) => lines.push(line),
      gatePassed: () => false,
      runGate: () => ({
        ok: true,
        failed: null,
        stamped: false,
        log: "gate.log",
        results: [],
      }),
    });
    expect(lines.join("\n")).toContain("?? b.txt");
  });

  it("adds test:visual to the required steps for UI changes on the branch", () => {
    git(["switch", "-q", "-c", "feature"]);
    commit("src/webview/x.css");
    expect(lib.stepsFor(root)).toContain("test:visual");
  });

  it("records the full tier in the stamp", () => {
    lib.runGate(root, { run: () => 0 });
    const stamp = JSON.parse(fs.readFileSync(lib.stampPath(root), "utf8")) as {
      tier: string;
    };
    expect(stamp.tier).toBe("full");
  });

  it("runs only the documentation levels for a documentation-only branch and stamps the tier", () => {
    git(["switch", "-q", "-c", "docs-feature"]);
    commit("docs/adr/0001-note.md");
    const docsLevels = validation.loadManifest().documentation.levels;
    expect(lib.tierFor(root)).toBe("documentation");
    expect(lib.stepsFor(root)).toEqual(docsLevels);
    const ran: string[] = [];
    const result = lib.runGate(root, {
      run: (script) => (ran.push(script), 0),
    });
    expect(ran).toEqual(docsLevels);
    expect(result).toMatchObject({ ok: true, stamped: true });
    const stamp = JSON.parse(fs.readFileSync(lib.stampPath(root), "utf8")) as {
      tier: string;
      steps: string[];
    };
    expect(stamp.tier).toBe("documentation");
    expect(stamp.steps).toEqual(docsLevels);
    expect(lib.gatePassed(root)).toBe(true);
  });
});
