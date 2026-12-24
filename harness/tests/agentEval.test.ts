/** @jest-environment node */
/**
 * Agent eval suite (harness/evals/README.md, specs/187-agent-evals): task
 * validation, code-based outcome graders, pass metrics, rubric output parsing,
 * isolated multi-trial runs with transcripts, judge wiring, CLI grading and the
 * tracked task bank.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const lib = createRequire(__filename)(
  path.join(REPO, "harness/lib/agentEval.js"),
) as {
  globToRegex(pattern: string): RegExp;
  validateTask(task: unknown): string[];
  loadTasks(root: string): {
    tasks: Array<Record<string, unknown>>;
    problems: string[];
  };
  gradeTask(
    task: { id: string; checks: Array<Record<string, unknown>> },
    opts: {
      root: string;
      base?: string;
      runCommand?: (command: string) => number;
      changed?: string[];
    },
  ): {
    taskId: string;
    pass: boolean;
    passed: number;
    total: number;
    score: number;
    checks: Array<{ type: string; ok: boolean; detail: string }>;
  };
  summarizeTaskTrials(
    trials: Array<{ pass: boolean; score?: number }>,
    k?: number,
  ): {
    trials: number;
    passed: number;
    meanScore: number;
    passAt1: number;
    passAtK: number | null;
    passAllK: number | null;
  };
  rubricDimensions(text: string): string[];
  summarizeJudge(value: unknown): {
    dimensions: number;
    scores: Record<string, number | null>;
    unknowns: string[];
    mean: number | null;
  };
  parseJudgeResult(text: string): {
    ok: boolean;
    problem?: string;
    value?: unknown;
  };
};

function git(cwd: string, args: string[]): void {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
}

function writeAt(root: string, rel: string, text: string): void {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
}

function initRepo(root: string): void {
  git(root, ["init", "-q"]);
  git(root, ["config", "user.email", "eval@example.com"]);
  git(root, ["config", "user.name", "Eval"]);
  git(root, ["add", "."]);
  git(root, ["commit", "-q", "-m", "base"]);
}

describe("task bank", () => {
  it("validates every tracked task and rubric", () => {
    const { tasks, problems } = lib.loadTasks(REPO);
    expect(problems).toEqual([]);
    expect(tasks.length).toBeGreaterThanOrEqual(11);
    expect(new Set(tasks.map((t) => t.kind))).toEqual(
      new Set(["capability", "regression"]),
    );
    expect(
      tasks.every(
        (t) => typeof t.reference === "string" && t.reference.length > 0,
      ),
    ).toBe(true);
  });

  it("rejects malformed task definitions", () => {
    expect(lib.validateTask(null)).toContain("must be a JSON object");
    const bad = lib.validateTask({
      id: "Bad ID",
      title: "",
      prompt: "",
      kind: "other",
      checks: [
        { type: "command" },
        { type: "nope" },
        { type: "file-matches", path: "x", pattern: "[" },
      ],
    });
    const text = bad.join("\n");
    expect(text).toContain("id must match");
    expect(text).toContain("title must be");
    expect(text).toContain("reference must describe");
    expect(text).toContain("checks[0].command");
    expect(text).toContain("checks[1].type");
    expect(text).toContain(
      "checks[2].pattern is not a valid regular expression",
    );
  });
});

describe("graders", () => {
  let root: string;
  const write = (rel: string, text: string): void => writeAt(root, rel, text);
  beforeEach(() => {
    root = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "agent-eval-")),
    );
    write("README.md", "# Demo\n");
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it("matches glob patterns", () => {
    expect(lib.globToRegex("specs/*/spec.md").test("specs/001-x/spec.md")).toBe(
      true,
    );
    expect(lib.globToRegex("specs/**").test("specs/001-x/spec.md")).toBe(true);
    expect(lib.globToRegex("specs/*/spec.md").test("specs/a/b/spec.md")).toBe(
      false,
    );
  });

  it("grades outcome checks and reports partial credit", () => {
    write("specs/001-demo/spec.md", "# Spec\n**Status**: Draft\n");
    write("specs/001-demo/bad.md", "see ./tmp/scratch\n");
    const result = lib.gradeTask(
      {
        id: "demo",
        checks: [
          { type: "changed-path", pattern: "specs/*/spec.md" },
          { type: "no-changed-path", pattern: "src/**" },
          { type: "file-exists", pattern: "specs/*/spec.md" },
          { type: "file-matches", path: "specs/*/spec.md", pattern: "Draft" },
          { type: "file-matches", path: "README.md", pattern: "nope" },
          { type: "file-matches", path: ".", pattern: "nope" },
          { type: "no-tmp-refs", paths: ["specs"] },
          { type: "command", command: "ok" },
        ],
      },
      {
        root,
        changed: ["specs/001-demo/spec.md"],
        runCommand: (cmd) => (cmd === "ok" ? 0 : 1),
      },
    );
    expect(result.pass).toBe(false);
    expect(result.passed).toBe(5);
    expect(result.total).toBe(8);
    expect(result.score).toBeCloseTo(5 / 8);
    expect(result.checks.find((c) => c.type === "no-tmp-refs")?.ok).toBe(false);
    expect(
      result.checks.find((c) => c.detail.includes("not an existing file"))?.ok,
    ).toBe(false);
  });

  it("detects committed and untracked changed paths", () => {
    initRepo(root);
    write("README.md", "# Changed\n");
    write("specs/001-demo/spec.md", "# New\n");
    const result = lib.gradeTask(
      {
        id: "changed",
        checks: [{ type: "changed-path", pattern: "specs/*/spec.md" }],
      },
      { root },
    );
    expect(result.pass).toBe(true);
    expect(result.checks[0].detail).toContain("specs/001-demo/spec.md");
  });
});

describe("metrics and judge parsing", () => {
  it("summarizes unbiased pass@1, pass@k and pass^k", () => {
    const oneOfTwo = lib.summarizeTaskTrials(
      [
        { pass: true, score: 1 },
        { pass: false, score: 0.5 },
      ],
      2,
    );
    expect(oneOfTwo.passAt1).toBe(0.5);
    expect(oneOfTwo.passAtK).toBe(1);
    expect(oneOfTwo.passAllK).toBe(0);
    expect(oneOfTwo.meanScore).toBeCloseTo(0.75);
    const allTwo = lib.summarizeTaskTrials([{ pass: true }, { pass: true }], 2);
    expect(allTwo.passAtK).toBe(1);
    expect(allTwo.passAllK).toBe(1);
    const k1 = lib.summarizeTaskTrials([{ pass: true }, { pass: false }], 1);
    expect(k1.passAtK).toBe(0.5);
    expect(k1.passAllK).toBe(0.5);
    expect(k1.passAtK).toBeCloseTo(0.5);
    expect(
      lib.summarizeTaskTrials([{ pass: true }, { pass: false }], 3).passAtK,
    ).toBeNull();
    expect(lib.summarizeTaskTrials([], 0).passAllK).toBeNull();
  });

  it("extracts rubric dimensions and summarizes scores with Unknowns", () => {
    const md = "- `clarity`: clear text\n- `risk`: missing risk\n";
    expect(lib.rubricDimensions(md)).toEqual(["clarity", "risk"]);
    const summary = lib.summarizeJudge({
      dimensions: {
        clarity: { score: 0.8, rationale: "ok" },
        risk: { score: null, rationale: "missing" },
      },
    });
    expect(summary.mean).toBeCloseTo(0.8);
    expect(summary.unknowns).toEqual(["risk"]);
    expect(summary.dimensions).toBe(2);
  });

  it("accepts valid rubric JSON with Unknown null scores and rejects malformed output", () => {
    expect(
      lib.parseJudgeResult(
        'noise\n```json\n{"dimensions":{"clarity":{"score":0.8,"rationale":"clear"},"risk":{"score":null,"rationale":"missing"}}}\n```',
      ).ok,
    ).toBe(true);
    expect(
      lib.parseJudgeResult(
        '{"dimensions":{"clarity":{"score":0.1,"rationale":"ok"}}} trailing } prose',
      ).ok,
    ).toBe(true);
    expect(
      lib.parseJudgeResult(
        'Use {x} then {"dimensions":{"clarity":{"score":0.9,"rationale":"ok"}}}',
      ).ok,
    ).toBe(true);
    expect(lib.parseJudgeResult("not json").ok).toBe(false);
    expect(lib.parseJudgeResult('{"dimensions":{}}').ok).toBe(false);
    expect(
      lib.parseJudgeResult('{"dimensions":{"x":{"score":2,"rationale":"y"}}}')
        .ok,
    ).toBe(false);
    expect(lib.parseJudgeResult('{"dimensions":[]}').ok).toBe(false);
  });
});

describe("agent-eval CLI", () => {
  let root: string;
  beforeEach(() => {
    root = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "agent-eval-cli-")),
    );
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  const CLI = path.join(REPO, "harness/bin/agent-eval.js");

  it("lists and checks the real tracked task bank", () => {
    const check = spawnSync(process.execPath, [CLI, "check"], {
      cwd: REPO,
      env: { ...process.env, EVAL_ROOT: REPO },
      encoding: "utf8",
    });
    expect(check.status).toBe(0);
    expect(check.stdout).toContain("tasks");
    const list = spawnSync(process.execPath, [CLI, "list"], {
      cwd: REPO,
      env: { ...process.env, EVAL_ROOT: REPO },
      encoding: "utf8",
    });
    expect(list.status).toBe(0);
    expect(list.stdout).toContain("spec-new-flow");
  });

  it("reports malformed task files without crashing list", () => {
    writeAt(root, "harness/evals/tasks/null.json", "null");
    const list = spawnSync(process.execPath, [CLI, "list"], {
      cwd: root,
      env: { ...process.env, EVAL_ROOT: root },
      encoding: "utf8",
    });
    expect(list.status).toBe(1);
    expect(list.stderr).toContain("null.json");
  });

  it("grades a task tree relative to a base ref via the CLI", () => {
    writeAt(root, "README.md", "# Demo\n");
    writeAt(
      root,
      "harness/evals/tasks/fake.json",
      JSON.stringify({
        id: "fake",
        title: "Fake task",
        kind: "capability",
        prompt: "Create the fake spec",
        reference: "Write specs/001-fake/spec.md.",
        checks: [{ type: "changed-path", pattern: "specs/*/spec.md" }],
      }),
    );
    initRepo(root);
    writeAt(root, "specs/001-fake/spec.md", "# Fake\n");
    const run = spawnSync(
      process.execPath,
      [CLI, "grade", "fake", "--root", root, "--base", "HEAD", "--json"],
      { cwd: root, env: { ...process.env, EVAL_ROOT: root }, encoding: "utf8" },
    );
    expect(run.status).toBe(0);
    const parsed = JSON.parse(run.stdout) as { pass: boolean; passed: number };
    expect(parsed.pass).toBe(true);
    expect(parsed.passed).toBe(1);
  });

  it("runs isolated trials that commit, captures transcripts, runs rubric judges and writes reports", () => {
    writeAt(root, "README.md", "# Demo\n");
    writeAt(
      root,
      "fake-agent.js",
      [
        "const fs = require('fs');",
        "const path = require('path');",
        "const cp = require('child_process');",
        "fs.mkdirSync('specs/001-fake', { recursive: true });",
        "fs.writeFileSync(path.join('specs', '001-fake', 'spec.md'), '# Fake spec\\n');",
        "cp.execFileSync('git', ['add', '.'], { stdio: 'ignore' });",
        "cp.execFileSync('git', ['commit', '-q', '-m', 'agent change'], { stdio: 'ignore' });",
        "console.log('fake agent ran');",
      ].join("\n"),
    );
    writeAt(
      root,
      "fake-judge.js",
      [
        "const dim = process.argv[5] || 'all';",
        "console.log(JSON.stringify({ dimensions: { [dim]: { score: 0.75, rationale: 'ok' } } }));",
      ].join("\n"),
    );
    writeAt(
      root,
      "harness/evals/rubrics/fake.md",
      "# Rubric\n\n- `clarity`: clear output\n",
    );
    writeAt(
      root,
      "harness/evals/tasks/fake.json",
      JSON.stringify({
        id: "fake",
        title: "Fake task",
        kind: "capability",
        prompt: "Create the fake spec",
        reference: "Write specs/001-fake/spec.md.",
        rubric: "fake",
        checks: [
          { type: "changed-path", pattern: "specs/*/spec.md" },
          { type: "file-exists", pattern: "specs/*/spec.md" },
          { type: "no-changed-path", pattern: "src/**" },
        ],
      }),
    );
    initRepo(root);
    const out = path.join(root, "specs/187-agent-evals/runs/test-run");
    const run = spawnSync(
      process.execPath,
      [
        CLI,
        "run",
        "--task",
        "fake",
        "--trials",
        "2",
        "--out",
        out,
        "--agent-cmd",
        "node fake-agent.js {promptFile}",
        "--rubric",
      ],
      {
        cwd: root,
        env: {
          ...process.env,
          EVAL_ROOT: root,
          FLOW_EVAL_JUDGE_CMD: "node fake-judge.js",
        },
        encoding: "utf8",
        timeout: 60000,
      },
    );
    expect(run.status).toBe(0);
    const results = JSON.parse(
      fs.readFileSync(path.join(out, "results.json"), "utf8"),
    ) as {
      base: string;
      results: Array<{
        id: string;
        metrics: {
          passed: number;
          trials: number;
          passAt1: number;
          passAtK: number | null;
          passAllK: number | null;
        };
        trials: Array<{
          judge?: { ok: boolean; summary: { mean: number | null } };
        }>;
      }>;
    };
    expect(results.results[0].id).toBe("fake");
    expect(results.results[0].metrics.passed).toBe(2);
    expect(results.results[0].metrics.trials).toBe(2);
    expect(results.results[0].metrics.passAt1).toBe(1);
    expect(results.results[0].metrics.passAtK).toBe(1);
    expect(results.results[0].metrics.passAllK).toBe(1);
    expect(results.results[0].trials[0].judge?.ok).toBe(true);
    expect(results.results[0].trials[0].judge?.summary.mean).toBeCloseTo(0.75);
    expect(fs.existsSync(path.join(out, "report.md"))).toBe(true);
    expect(fs.readFileSync(path.join(out, "report.md"), "utf8")).toContain(
      "Rubric judge",
    );
    const files = fs.readdirSync(path.join(out, "transcripts"));
    expect(files.length).toBeGreaterThanOrEqual(4);
    expect(files.some((f) => f.includes("judge-input"))).toBe(true);
  });
});
