/** @jest-environment node */
/**
 * ADR 0019: the two command entry points. Parsing and resolution are tested
 * here; the lifecycle itself is covered in waveRunner.test.ts. The dry-run
 * integration runs the real script in a temporary git repo.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const chain = createRequire(__filename)(
  path.join(REPO, "harness/bin/chain-next.js"),
) as {
  parseArgs(args: string[]): {
    dryRun: boolean;
    only: string | null;
    maxWaves: number | null;
    noInstall: boolean;
    help: boolean;
  };
  resolveMain(start?: string): string;
  USAGE: string;
};
const finish = createRequire(__filename)(
  path.join(REPO, "harness/bin/wave-finish.js"),
) as {
  parseArgs(
    args: string[],
    env?: Record<string, string | undefined>,
  ): {
    waveId: string | null;
    autoNext: boolean;
    maxWaves: number | null;
    noInstall: boolean;
    help: boolean;
  };
  resolveMain(start?: string): string;
  resolveWaveId(
    main: string,
    explicitId: string | null,
    env?: Record<string, string | undefined>,
    cwd?: string,
  ): string;
  USAGE: string;
};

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

function write(dir: string, rel: string, text: string): void {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), text);
}

let root: string;

function setupRepo(): void {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "wave-cli-")));
  git(root, ["init", "-q", "-b", "develop"]);
  write(
    root,
    "harness/config/waves.json",
    `${JSON.stringify(
      {
        base: "develop",
        agent: "flow-wave",
        waves: [
          {
            id: "wave-0",
            title: "First",
            name: "arch-wave-0",
            branch: "arch-wave-0",
            spec: "specs/wave-0/spec.md",
            plan: "specs/wave-0/plan.md",
            status: "pending",
          },
          {
            id: "wave-1",
            title: "Second",
            name: "arch-wave-1",
            branch: "arch-wave-1",
            spec: "specs/wave-1/spec.md",
            plan: "specs/wave-1/plan.md",
            status: "pending",
          },
        ],
      },
      null,
      2,
    )}\n`,
  );
  write(root, "specs/wave-0/spec.md", "# Spec\n");
  write(root, "specs/wave-0/plan.md", "# Plan\n");
  write(root, "specs/wave-1/spec.md", "# Spec\n");
  write(root, "specs/wave-1/plan.md", "# Plan\n");
  write(root, ".gitignore", ".opencode/worktrees/\ntmp/\n");
  git(root, ["add", "."]);
  git(root, ["commit", "-q", "-m", "base"]);
}

afterEach(() => {
  if (root) fs.rmSync(root, { recursive: true, force: true });
  root = "";
});

describe("chain-next parseArgs", () => {
  it("defaults to a live start", () => {
    expect(chain.parseArgs([])).toEqual({
      dryRun: false,
      only: null,
      maxWaves: null,
      noInstall: false,
      help: false,
    });
  });

  it("parses the safety flags", () => {
    expect(
      chain.parseArgs([
        "--dry-run",
        "--only",
        "wave-2",
        "--max-waves",
        "2",
        "--no-install",
      ]),
    ).toMatchObject({
      dryRun: true,
      only: "wave-2",
      maxWaves: 2,
      noInstall: true,
    });
  });

  it("rejects missing or invalid values and unknown flags", () => {
    expect(() => chain.parseArgs(["--only"])).toThrow(/--only needs a value/);
    expect(() => chain.parseArgs(["--max-waves", "0"])).toThrow(
      /positive integer/,
    );
    expect(() => chain.parseArgs(["--nope"])).toThrow(/Unknown argument/);
  });
});

describe("wave-finish parseArgs and resolveWaveId", () => {
  it("parses the wave id, --no-next and env max", () => {
    expect(finish.parseArgs(["wave-0", "--no-next"])).toMatchObject({
      waveId: "wave-0",
      autoNext: false,
    });
    expect(finish.parseArgs([], { FLOW_WAVE_MAX_WAVES: "3" })).toMatchObject({
      maxWaves: 3,
    });
    expect(() => finish.parseArgs([], { FLOW_WAVE_MAX_WAVES: "zero" })).toThrow(
      /FLOW_WAVE_MAX_WAVES must be a positive integer/,
    );
    expect(() => finish.parseArgs(["wave-0", "wave-1"])).toThrow(
      /Unexpected extra wave id/,
    );
    expect(() => finish.parseArgs(["--nope"])).toThrow(/Unknown argument/);
  });

  it("resolves explicit id, env id, then the checked-out wave branch", () => {
    setupRepo();
    expect(finish.resolveWaveId(root, "wave-1", {}, root)).toBe("wave-1");
    expect(
      finish.resolveWaveId(root, null, { FLOW_WAVE_ID: "wave-0" }, root),
    ).toBe("wave-0");

    git(root, ["switch", "-q", "-c", "arch-wave-1"]);
    expect(finish.resolveWaveId(root, null, {}, root)).toBe("wave-1");

    git(root, ["switch", "-q", "--detach"]);
    expect(() => finish.resolveWaveId(root, null, {}, root)).toThrow(
      /Detached HEAD/,
    );
  });

  it("rejects a branch that is not a wave branch", () => {
    setupRepo();
    git(root, ["switch", "-q", "-c", "feature/other"]);
    expect(() => finish.resolveWaveId(root, null, {}, root)).toThrow(
      /not a wave branch/,
    );
  });
});

describe("resolveMain", () => {
  it("returns the main checkout inside a repo", () => {
    setupRepo();
    expect(chain.resolveMain(root)).toBe(root);
    expect(finish.resolveMain(root)).toBe(root);
  });

  it("fails clearly outside a git checkout", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wave-not-git-"));
    try {
      expect(() => chain.resolveMain(dir)).toThrow(/Not inside a git checkout/);
      expect(() => finish.resolveMain(dir)).toThrow(
        /Not inside a git checkout/,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("chain-next --dry-run integration", () => {
  it("prints the next command without changing the manifest or worktrees", () => {
    setupRepo();
    const before = fs.readFileSync(
      path.join(root, "harness/config/waves.json"),
      "utf8",
    );
    const r = spawnSync(
      process.execPath,
      [path.join(REPO, "harness/bin/chain-next.js"), "--dry-run"],
      { cwd: root, encoding: "utf8", env: ENV },
    );
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("dry run");
    expect(r.stdout).toContain("wave-0");
    expect(r.stdout).toContain("--file specs/wave-0/plan.md");
    expect(
      fs.readFileSync(path.join(root, "harness/config/waves.json"), "utf8"),
    ).toBe(before);
    expect(
      fs.existsSync(path.join(root, ".opencode", "worktrees", "arch-wave-0")),
    ).toBe(false);
  });
});
