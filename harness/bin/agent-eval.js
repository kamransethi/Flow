#!/usr/bin/env node
/**
 * Agent eval suite CLI (harness/evals/README.md).
 *
 *   node harness/bin/agent-eval.js list
 *   node harness/bin/agent-eval.js check
 *   node harness/bin/agent-eval.js grade <task-id> [--root <dir>] [--base <ref>] [--json]
 *   node harness/bin/agent-eval.js run [--task <id>...] [--trials <n>] [--base <ref>]
 *        [--out <dir>] [--agent-cmd "<cmd with {promptFile}>"] [--rubric] [--dry-run] [--keep]
 *
 * `run` pins the base ref to a commit SHA, starts each trial in its own detached
 * git worktree, captures the agent transcript and produced-change packet under
 * the results directory, grades the produced tree with code-based checks,
 * optionally calls a rubric judge command once per rubric dimension
 * (`FLOW_EVAL_JUDGE_CMD <rubric> <prompt-file> <judge-input-file> <dimension>`
 * returning JSON `{dimensions:{<dimension>:{score,rationale}}}`), summarizes
 * pass@1/pass@k/pass^k, writes results.json/report.md, and removes the worktree
 * unless --keep. It exits non-zero on a trial error, judge error or a failed
 * regression trial.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const {
  loadTasks,
  findTask,
  gradeTask,
  changedPaths,
  summarizeTaskTrials,
  rubricDimensions,
  summarizeJudge,
  parseJudgeResult,
} = require("../lib/agentEval");

const MAX_BUFFER = 64 * 1024 * 1024;
const BOOLEAN_FLAGS = new Set(["--json", "--dry-run", "--keep", "--rubric"]);

function repoRoot() {
  return process.env.EVAL_ROOT
    ? path.resolve(process.env.EVAL_ROOT)
    : path.resolve(__dirname, "../..");
}

function option(args, name, fallback) {
  const index = args.indexOf(name);
  if (index < 0) return fallback;
  const value = args[index + 1];
  return value && !value.startsWith("--") ? value : fallback;
}

function optionAll(args, name) {
  const out = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === name && args[i + 1] && !args[i + 1].startsWith("--")) out.push(args[i + 1]);
  }
  return out;
}

function positional(args) {
  const out = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith("--")) {
      if (!BOOLEAN_FLAGS.has(args[i])) i++;
      continue;
    }
    out.push(args[i]);
  }
  return out;
}

function shellCommand(command, opts = {}) {
  const run = spawnSync(command, {
    cwd: opts.cwd,
    shell: true,
    encoding: "utf8",
    timeout: opts.timeoutMs ?? 120000,
    maxBuffer: MAX_BUFFER,
    env: process.env,
  });
  const error = run.error ? `\n${run.error.message}` : "";
  return {
    status: run.status ?? 1,
    output: `${run.stdout ?? ""}${run.stderr ?? ""}${error}`,
  };
}

function defaultRunCommand(root) {
  return (command, timeoutMs) => shellCommand(command, { cwd: root, timeoutMs }).status;
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function resolveCommit(root, ref) {
  const r = spawnSync("git", ["rev-parse", "--verify", `${ref}^{commit}`], {
    cwd: root,
    encoding: "utf8",
  });
  if (r.status !== 0) throw new Error(`cannot resolve base ref ${ref}`);
  return r.stdout.trim();
}

function removeWorktree(root, worktreePath) {
  const nm = path.join(worktreePath, "node_modules");
  try {
    if (fs.lstatSync(nm).isSymbolicLink()) fs.unlinkSync(nm);
  } catch {
    // no linked node_modules
  }
  const r = spawnSync("git", ["worktree", "remove", "--force", worktreePath], {
    cwd: root,
    encoding: "utf8",
  });
  if (r.status !== 0 && fs.existsSync(worktreePath)) {
    fs.rmSync(worktreePath, { recursive: true, force: true });
  }
  spawnSync("git", ["worktree", "prune"], { cwd: root, encoding: "utf8" });
}

function createWorktree(root, name, base) {
  const wt = path.join(root, ".opencode", "worktrees", name);
  ensureDir(path.dirname(wt));
  const r = spawnSync("git", ["worktree", "add", "--detach", "-q", wt, base], {
    cwd: root,
    encoding: "utf8",
  });
  if (r.status !== 0) throw new Error(`git worktree add failed: ${r.stderr || r.stdout}`);
  const source = path.join(root, "node_modules");
  const dest = path.join(wt, "node_modules");
  if (fs.existsSync(source) && fs.existsSync(path.join(wt, "package-lock.json")) && !fs.existsSync(dest)) {
    try {
      fs.symlinkSync(path.resolve(source), dest, process.platform === "win32" ? "junction" : "dir");
    } catch {
      // checks that need dependencies are responsible for their own bootstrap
    }
  }
  return wt;
}

function runAgent(task, trial, opts, cwd, promptFile) {
  if (!opts.agentCmd) {
    const bin = process.env.FLOW_EVAL_AGENT_BIN || "opencode";
    const title = `eval: ${task.id} (#${trial})`;
    const r = spawnSync(bin, ["run", "--auto", "--title", title, task.prompt], {
      cwd,
      encoding: "utf8",
      timeout: 1200000,
      maxBuffer: MAX_BUFFER,
      env: process.env,
    });
    return {
      status: r.status ?? 1,
      output: `${r.stdout ?? ""}${r.stderr ?? ""}${r.error ? `\n${r.error.message}` : ""}`,
      command: `${bin} run --auto --title ${JSON.stringify(title)} <prompt>`,
    };
  }
  const command = opts.agentCmd
    .replace(/\{promptFile\}/g, JSON.stringify(promptFile))
    .replace(/\{prompt\}/g, JSON.stringify(task.prompt));
  const result = shellCommand(command, { cwd, timeoutMs: 1200000 });
  return { ...result, command };
}

function collectJudgeInput(wt, baseSha, task, transcriptText) {
  const lines = [
    "# Judge input",
    "",
    "## Prompt",
    "",
    task.prompt,
    "",
    "## Agent transcript",
    "",
    "```text",
    transcriptText.slice(0, 20000),
    "```",
    "",
    "## Produced changes",
    "",
  ];
  let changed = [];
  try {
    changed = changedPaths(wt, baseSha);
  } catch {
    changed = [];
  }
  lines.push(`Changed paths: ${changed.join(", ") || "(none)"}`);
  for (const rel of changed) {
    if (!/\.(md|markdown|json|txt|ts|tsx|js|cjs|mjs|css|html?|ya?ml)$/i.test(rel)) continue;
    try {
      const abs = path.join(wt, rel);
      const stat = fs.statSync(abs);
      if (!stat.isFile() || stat.size > 64 * 1024) continue;
      const text = fs.readFileSync(abs, "utf8");
      if (text.includes("\u0000")) continue;
      lines.push("", `### ${rel}`, "", "```text", text.slice(0, 8000), "```");
    } catch {
      // skip unreadable changed path
    }
  }
  return lines.join("\n");
}

function judgeTrial(task, root, wt, promptFile, judgeInputFile, trialId, outDir) {
  const judge = process.env.FLOW_EVAL_JUDGE_CMD;
  if (!judge) {
    return { ok: false, dimensions: {}, summary: summarizeJudge({}), errors: ["FLOW_EVAL_JUDGE_CMD is not set"] };
  }
  const rubric = path.join(root, "harness/evals/rubrics", `${task.rubric}.md`);
  const rubricText = fs.existsSync(rubric) ? fs.readFileSync(rubric, "utf8") : "";
  const dims = rubricDimensions(rubricText);
  if (dims.length === 0) {
    ensureDir(outDir);
    const message = `rubric ${task.rubric} has no "- \`dimension\`:" lines`;
    fs.writeFileSync(
      path.join(outDir, `judge-${trialId}.json`),
      JSON.stringify({ dimensions: {}, summary: summarizeJudge({}), errors: [message] }, null, 2) + "\n",
    );
    return { ok: false, dimensions: {}, summary: summarizeJudge({}), errors: [message], file: `judge-${trialId}.json` };
  }
  const targets = dims;
  const merged = {};
  const errors = [];
  for (const dim of targets) {
    const args = [rubric, promptFile, judgeInputFile].filter(Boolean).map((a) => JSON.stringify(a));
    if (dim) args.push(JSON.stringify(dim));
    const r = shellCommand(`${judge} ${args.join(" ")}`, { cwd: wt, timeoutMs: 300000 });
    if (r.status !== 0) {
      errors.push(`judge exited ${r.status}${dim ? ` for ${dim}` : ""}: ${r.output.trim().slice(0, 200)}`);
      continue;
    }
    const parsed = parseJudgeResult(r.output);
    if (!parsed.ok) {
      errors.push(`${dim || "judge"}: ${parsed.problem}`);
      continue;
    }
    if (dim) {
      if (!(dim in parsed.value.dimensions)) errors.push(`judge missing dimension ${dim}`);
      for (const key of Object.keys(parsed.value.dimensions)) {
        if (key !== dim) errors.push(`judge returned unexpected dimension ${key} for ${dim}`);
      }
    }
    for (const [key, value] of Object.entries(parsed.value.dimensions)) {
      if (!dim || key === dim) merged[key] = value;
    }
  }
  if (dims.length) {
    for (const dim of dims) {
      if (!(dim in merged)) errors.push(`judge missing dimension ${dim}`);
    }
  }
  const summary = summarizeJudge({ dimensions: merged });
  const outRel = `judge-${trialId}.json`;
  ensureDir(outDir);
  fs.writeFileSync(
    path.join(outDir, outRel),
    JSON.stringify({ dimensions: merged, summary, errors }, null, 2) + "\n",
  );
  return { ok: errors.length === 0, dimensions: merged, summary, errors, file: outRel };
}

function commandList(root) {
  const { tasks, problems } = loadTasks(root);
  for (const p of problems) console.error(`eval:agent  ${p}`);
  for (const task of tasks) {
    console.log(
      `${String(task?.id ?? "(invalid)").padEnd(30)} ${String(task?.kind ?? "?").padEnd(10)} ${String(task?.title ?? "")}`,
    );
  }
  return problems.length ? 1 : 0;
}

function commandCheck(root) {
  const { tasks, problems } = loadTasks(root);
  if (problems.length) {
    for (const p of problems) console.error(`eval:agent  ${p}`);
    return 1;
  }
  console.log(`eval:agent  OK (${tasks.length} tasks)`);
  return 0;
}

function commandGrade(root, args) {
  const id = positional(args.slice(1))[0];
  if (!id) {
    console.error("usage: agent-eval grade <task-id> [--root <dir>] [--base <ref>] [--json]");
    return 1;
  }
  const { tasks, problems } = loadTasks(root);
  if (problems.length) {
    for (const p of problems) console.error(`eval:agent  ${p}`);
    return 1;
  }
  const task = findTask(tasks, id);
  if (!task) {
    console.error(`eval:agent  unknown task ${id}`);
    return 1;
  }
  const gradeRoot = path.resolve(option(args, "--root", root));
  let base;
  try {
    base = resolveCommit(gradeRoot, option(args, "--base", "HEAD"));
  } catch (err) {
    console.error(`eval:agent  ${err.message}`);
    return 1;
  }
  const result = gradeTask(task, { root: gradeRoot, base, runCommand: defaultRunCommand(gradeRoot) });
  if (args.includes("--json")) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    for (const check of result.checks) {
      console.log(`${check.ok ? "PASS" : "FAIL"} ${check.type}: ${check.detail}`);
    }
    console.log(`eval:agent  ${result.pass ? "PASS" : "FAIL"} ${task.id} (${result.passed}/${result.total})`);
  }
  return result.pass ? 0 : 1;
}

function dryRunAgent(task, trial, opts) {
  if (opts.agentCmd) {
    return opts.agentCmd
      .replace(/\{promptFile\}/g, "<promptFile>")
      .replace(/\{prompt\}/g, "<prompt>");
  }
  return `${process.env.FLOW_EVAL_AGENT_BIN || "opencode"} run --auto --title ${JSON.stringify(`eval: ${task.id} (#${trial})`)} <prompt>`;
}

function commandRun(root, args) {
  const { tasks, problems } = loadTasks(root);
  if (problems.length) {
    for (const p of problems) console.error(`eval:agent  ${p}`);
    return 1;
  }
  const ids = optionAll(args, "--task");
  const selected = ids.length ? tasks.filter((t) => ids.includes(t?.id)) : tasks;
  if (ids.some((id) => !tasks.some((t) => t?.id === id))) {
    console.error(`eval:agent  unknown task id in ${ids.join(", ")}`);
    return 1;
  }
  if (selected.length === 0) {
    console.error("eval:agent  no tasks selected");
    return 1;
  }
  const rawTrials = Number(option(args, "--trials", "1"));
  const trials = Math.max(1, Number.isFinite(rawTrials) ? Math.floor(rawTrials) : 1);
  const baseRef = option(args, "--base", "HEAD");
  let baseSha;
  try {
    baseSha = resolveCommit(root, baseRef);
  } catch (err) {
    console.error(`eval:agent  ${err.message}`);
    return 1;
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const outDir = path.resolve(option(args, "--out", path.join(root, "specs/187-agent-evals/runs", stamp)));
  const dryRun = args.includes("--dry-run");
  const keep = args.includes("--keep");
  const useJudge = args.includes("--rubric");
  const opts = { agentCmd: option(args, "--agent-cmd") };
  const summary = [];
  let trialError = false;
  for (const task of selected) {
    const taskTrials = [];
    for (let n = 1; n <= trials; n++) {
      const wtName = `eval-${task.id}-${stamp}-${n}`;
      if (dryRun) {
        console.log(`[dry-run] ${task.id} trial ${n}: git worktree add --detach .opencode/worktrees/${wtName} ${baseSha}`);
        console.log(`[dry-run] ${task.id} trial ${n}: cd .opencode/worktrees/${wtName} && ${dryRunAgent(task, n, opts)}`);
        taskTrials.push({ trial: n, pass: null, score: 0, checks: [] });
        continue;
      }
      const wt = createWorktree(root, wtName, baseSha);
      const transcriptDir = path.join(outDir, "transcripts");
      ensureDir(transcriptDir);
      const transcriptFile = path.join(transcriptDir, `${task.id}-trial-${n}.md`);
      const promptFile = path.join(transcriptDir, `${task.id}-trial-${n}.prompt.md`);
      const transcriptRel = path.relative(outDir, transcriptFile).split(path.sep).join("/");
      try {
        if (task.setup) {
          const setup = shellCommand(task.setup, { cwd: wt, timeoutMs: 120000 });
          if (setup.status !== 0) {
            throw new Error(`setup exited ${setup.status}: ${setup.output.trim().slice(0, 200)}`);
          }
        }
        fs.writeFileSync(promptFile, `# ${task.id} trial ${n}\n\n${task.prompt}\n`);
        const started = new Date();
        const agent = runAgent(task, n, opts, wt, promptFile);
        const transcript = [
          `# Eval transcript: ${task.id} trial ${n}`,
          "",
          `Prompt:`,
          "",
          task.prompt,
          "",
          `Command: \`${agent.command}\``,
          `Exit: ${agent.status}`,
          `Started: ${started.toISOString()}`,
          `Finished: ${new Date().toISOString()}`,
          "",
          "```text",
          agent.output,
          "```",
          "",
        ].join("\n");
        fs.writeFileSync(transcriptFile, transcript);
        const graded = gradeTask(task, { root: wt, base: baseSha, runCommand: defaultRunCommand(wt) });
        const entry = { trial: n, ...graded, transcript: transcriptRel };
        if (useJudge && task.rubric) {
          const judgeInputFile = path.join(transcriptDir, `${task.id}-trial-${n}.judge-input.md`);
          fs.writeFileSync(judgeInputFile, collectJudgeInput(wt, baseSha, task, transcript));
          entry.judge = judgeTrial(task, root, wt, promptFile, judgeInputFile, `${task.id}-trial-${n}`, outDir);
          if (!entry.judge.ok) trialError = true;
        }
        taskTrials.push(entry);
      } catch (err) {
        trialError = true;
        taskTrials.push({
          trial: n,
          pass: false,
          passed: 0,
          total: task.checks.length,
          score: 0,
          checks: [],
          error: String(err.message ?? err),
          transcript: fs.existsSync(transcriptFile) ? transcriptRel : null,
        });
      } finally {
        if (!keep) removeWorktree(root, wt);
      }
    }
    const metrics = dryRun
      ? { trials: 0, passed: 0, meanScore: 0, passAt1: 0, passAtK: null, passAllK: null }
      : summarizeTaskTrials(taskTrials, trials);
    if (!dryRun && task.kind === "regression" && metrics.passed < metrics.trials) trialError = true;
    const row = { id: task.id, title: task.title, kind: task.kind, metrics, trials: taskTrials };
    summary.push(row);
    if (!dryRun) {
      const fmt = (value) => (value === null || value === undefined ? "n/a" : value.toFixed(2));
      const judgeError = taskTrials.some((t) => t.judge && !t.judge.ok);
      console.log(
        `${row.id}: ${metrics.passed}/${metrics.trials} passed (pass@1 ${fmt(metrics.passAt1)}, pass^${trials} ${fmt(metrics.passAllK)})${judgeError ? " [judge error]" : ""}`,
      );
    }
  }
  if (!dryRun) {
    ensureDir(outDir);
    const result = {
      version: 1,
      base: baseSha,
      baseRef,
      trialsPerTask: trials,
      createdAt: new Date().toISOString(),
      results: summary,
    };
    fs.writeFileSync(path.join(outDir, "results.json"), JSON.stringify(result, null, 2) + "\n");
    const fmt = (value) => (value === null || value === undefined ? "n/a" : value.toFixed(2));
    const judgeLines = [];
    for (const row of summary) {
      for (const trial of row.trials) {
        if (!trial.judge) continue;
        const s = trial.judge.summary;
        const mean = s.mean === null ? "Unknown" : fmt(s.mean);
        judgeLines.push(
          `- ${row.id} trial ${trial.trial}: mean ${mean}${s.unknowns.length ? `; unknown: ${s.unknowns.join(", ")}` : ""}${trial.judge.ok ? "" : `; errors: ${trial.judge.errors.join("; ")}`}`,
        );
      }
    }
    const report = [
      "# Agent eval run",
      "",
      `Base: \`${baseSha}\`${baseRef !== baseSha ? ` (requested \`${baseRef}\`)` : ""} · Trials per task: ${trials} · Created: ${result.createdAt}`,
      "",
      "| Task | Kind | Passed | pass@1 | pass@" + trials + " | pass^" + trials + " |",
      "| --- | --- | --- | --- | --- | --- |",
      ...summary.map(
        (r) =>
          `| ${r.id} | ${r.kind} | ${r.metrics.passed}/${r.metrics.trials} | ${fmt(r.metrics.passAt1)} | ${fmt(r.metrics.passAtK)} | ${fmt(r.metrics.passAllK)} |`,
      ),
      "",
      ...(judgeLines.length ? ["## Rubric judge", "", ...judgeLines, ""] : []),
      "Read the transcripts before trusting a score; failures may be task or grader bugs.",
      "",
    ].join("\n");
    fs.writeFileSync(path.join(outDir, "report.md"), report);
    console.log(`eval:agent  wrote ${path.relative(root, outDir).split(path.sep).join("/")}/{results.json,report.md,transcripts/}`);
    if (trialError) {
      console.error("eval:agent  failed: a trial errored, a judge errored, or a regression task did not pass all trials");
      return 1;
    }
  }
  return 0;
}

function main(argv = process.argv.slice(2)) {
  const [command, ...rest] = argv;
  const root = repoRoot();
  if (!command || command === "--help" || command === "-h") {
    console.log("usage: agent-eval.js list | check | grade <task> | run [--task <id>]... [--trials n] [--base ref] [--out dir] [--agent-cmd cmd] [--rubric] [--dry-run] [--keep]");
    return command ? 0 : 2;
  }
  if (command === "list") return commandList(root);
  if (command === "check") return commandCheck(root);
  if (command === "grade") return commandGrade(root, argv);
  if (command === "run") return commandRun(root, argv);
  console.error(`eval:agent  unknown command ${command}`);
  return 2;
}

if (require.main === module) process.exit(main());

module.exports = { main };
