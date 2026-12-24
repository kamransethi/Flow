/** @jest-environment node */
/**
 * ADR 0019: cost of one feature run from OpenCode's session records.
 * `harness/lib/agentCost.js` is pure: parse a `session_v2` row, summarize
 * sessions and format the ledger row.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const lib = createRequire(__filename)(
  path.join(REPO, "harness/lib/agentCost.js"),
) as {
  parseSessionRow(row: Record<string, unknown>): {
    sessionId: string;
    usd: number;
    usage: {
      input: number;
      output: number;
      cacheRead: number;
      cacheWrite: number;
    };
    timestamps: number[];
  };
  activeMinutes(timestamps: number[], gapMinutes?: number): number;
  summarize(sessions: Array<ReturnType<typeof lib.parseSessionRow>>): {
    sessions: number;
    usd: number;
    tokens: {
      input: number;
      output: number;
      cacheRead: number;
      cacheWrite: number;
    };
    activeMinutes: number;
  };
  ledgerRow(
    summary: {
      sessions: number;
      usd: number;
      tokens: {
        input: number;
        output: number;
        cacheRead: number;
        cacheWrite: number;
      };
      activeMinutes: number;
    },
    meta: { date: string; branch: string; commits: number },
  ): string;
  LEDGER_HEADER: string;
};
const bin = createRequire(__filename)(
  path.join(REPO, "harness/bin/agent-cost.js"),
) as {
  record(repo: string, row: string, spec: string): string;
};

const row = {
  id: "ses_1",
  cost: 1.5,
  tokens_input: 1000,
  tokens_output: 200,
  tokens_cache_read: 4000,
  tokens_cache_write: 50,
  time_created: 1_000_000,
  time_updated: 1_120_000,
};

describe("OpenCode run cost", () => {
  it("parses a session row into cost, tokens and timestamps", () => {
    expect(lib.parseSessionRow(row)).toEqual({
      sessionId: "ses_1",
      usd: 1.5,
      usage: { input: 1000, output: 200, cacheRead: 4000, cacheWrite: 50 },
      timestamps: [1_000_000, 1_120_000],
    });
  });

  it("treats missing numeric columns as zero", () => {
    expect(lib.parseSessionRow({ id: "ses_2" })).toEqual({
      sessionId: "ses_2",
      usd: 0,
      usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      timestamps: [],
    });
  });

  it("sums sessions, tokens and active minutes", () => {
    const s = lib.summarize([
      lib.parseSessionRow(row),
      lib.parseSessionRow({
        ...row,
        id: "ses_2",
        cost: 0.25,
        time_created: 1_150_000,
        time_updated: 1_160_000,
      }),
    ]);
    expect(s.sessions).toBe(2);
    expect(s.usd).toBeCloseTo(1.75);
    expect(s.tokens).toEqual({
      input: 2000,
      output: 400,
      cacheRead: 8000,
      cacheWrite: 100,
    });
    expect(s.activeMinutes).toBe(3);
  });

  it("formats the ledger row with the OpenCode columns", () => {
    const s = lib.summarize([lib.parseSessionRow(row)]);
    expect(lib.LEDGER_HEADER).toContain("OpenCode sessions");
    expect(
      lib.ledgerRow(s, { date: "2026-12-18", branch: "feat/x", commits: 2 }),
    ).toBe(
      "| 2026-12-18 | `feat/x` | 2 | 1 | $1.50 | 2 | 1.0k / 0.2k / 4.0k / 0.1k |",
    );
  });

  it("counts gaps of at most 5 minutes between events", () => {
    expect(lib.activeMinutes([0, 60_000, 300_000, 900_000])).toBe(5);
  });

  it("records a row into a spec's cost.md with the shared header", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "agent-cost-"));
    try {
      fs.mkdirSync(path.join(root, "specs/001-demo"), { recursive: true });
      const row =
        "| 2026-12-21 | `feat/x` | 1 | 2 | $0.50 | 5 | 1.0k / 0.2k / 4.0k / 0.1k |";
      const file = bin.record(root, row, "specs/001-demo");
      expect(file).toBe(path.join(root, "specs/001-demo", "cost.md"));
      const text = fs.readFileSync(file, "utf8");
      expect(text).toContain("# Cost per run — specs/001-demo");
      expect(text).toContain("OpenCode sessions");
      expect(text).toContain(row);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("records from the CLI with an explicit --spec and no sessions db", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "agent-cost-cli-"));
    const env = {
      ...process.env,
      FLOW_OPENCODE_DB: path.join(root, "missing.db"),
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@example.test",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@example.test",
    };
    try {
      fs.mkdirSync(path.join(root, "specs/001-demo"), { recursive: true });
      fs.writeFileSync(path.join(root, "specs/001-demo/spec.md"), "# Spec\n");
      spawnSync("git", ["init", "-q", "-b", "develop"], { cwd: root, env });
      spawnSync("git", ["add", "."], { cwd: root, env });
      spawnSync("git", ["commit", "-q", "-m", "base"], { cwd: root, env });
      const run = spawnSync(
        process.execPath,
        [
          path.join(REPO, "harness/bin/agent-cost.js"),
          "--record",
          "--spec",
          "specs/001-demo",
        ],
        { cwd: root, env, encoding: "utf8" },
      );
      expect(run.status).toBe(0);
      expect(run.stdout).toContain("Recorded in");
      const text = fs.readFileSync(
        path.join(root, "specs/001-demo/cost.md"),
        "utf8",
      );
      expect(text).toContain("# Cost per run — specs/001-demo");
      expect(text).toContain("`develop`");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
