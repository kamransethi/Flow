# Agent eval suite

Tracked evaluation tasks for the Flow agent harness (spec
`specs/187-agent-evals/spec.md`). The goal is to check the promises in
`AGENTS.md`, `harness/docs/` and the skills — not just app tests — with
repeatable tasks, outcome graders, transcripts and pass-rate metrics.

Durable artifacts (task definitions, rubrics, results, reports, transcripts)
live in the repository: tasks/rubrics here under `harness/evals/`; run outputs
under `specs/187-agent-evals/runs/`. Nothing durable goes in `tmp/`.

## Layout

- `tasks/*.json` — one task per file: `id`, `title`, `kind`
  (`capability` or `regression`), `prompt`, `reference` (the known working
  solution/approach that proves the task is solvable and the graders accept a
  valid outcome), optional `setup` shell command, optional `rubric`, and
  code-based `checks`.
- `rubrics/*.md` — model-judge rubrics, one dimension per `- \`dimension\`:`
  line, scored 0..1 or `null` for Unknown. The judge is called once per
  dimension with only that dimension requested; isolate dimensions and
  calibrate against owner-labelled samples before trusting scores. No live
  calibration labels ship with the seed suite, so treat raw judge scores as
  uncalibrated signals, not ground truth.
- Check types (outcome-oriented; never grade exact tool sequences):
  - `command` — run a shell command and require exit 0.
  - `changed-path` / `no-changed-path` — glob match against paths changed
    relative to the pinned base commit (`git diff --name-only <base-sha>` plus
    untracked files, so committed agent work counts).
  - `file-exists` — glob over repository files.
  - `file-matches` — file or glob whose content matches a regex.
  - `no-tmp-refs` — no tmp scratch references in the given tracked
    directories.
- `npm run eval:agent -- list | check | grade <task> | run ...`
  (`npm run lint:evals` runs `check` in `lint:all`).

## Usage

```bash
npm run eval:agent -- check
npm run eval:agent -- list
npm run eval:agent -- grade spec-new-flow --root <worktree> --base <ref>
npm run eval:agent -- run --task docs-only-no-spec --trials 3 --dry-run
npm run eval:agent -- run --task spec-new-flow --trials 3 --base develop
```

`run` resolves `--base` to a commit SHA, starts each trial in a fresh detached
worktree at that SHA, captures the prompt, agent output, timing and produced
changes to `specs/187-agent-evals/runs/<stamp>/transcripts/`, grades the
produced tree, writes `results.json` and `report.md`, and removes the worktree
unless `--keep` is passed. It exits non-zero if a trial errors, a judge errors,
or a `regression` task does not pass every trial. Set `FLOW_EVAL_AGENT_BIN` to
override the `opencode` binary or `--agent-cmd "<cmd with {promptFile}>"` for a
custom agent (`{promptFile}` is the preferred placeholder; `{prompt}` is
shell-quoted and can be fragile with quotes on Windows).

Rubric grading is opt-in: set `--rubric` when a task names a rubric and
`FLOW_EVAL_JUDGE_CMD` to a judge executable invoked as
`<rubric-md> <prompt-file> <judge-input-file> <dimension>`. The judge input
contains the prompt, transcript and produced changed files. The judge prints
JSON `{dimensions:{<dimension>:{score,rationale}}}` (`score` 0..1 or `null` for
Unknown); results/report record scores, unknowns and judge errors.

## Rules

- Source tasks from real failures and manual checks; the suite has 14 tasks
  and should grow toward ~20-50. Start capability tasks at low pass rates;
  keep regression tasks near 100%.
- Factory-discipline artifact tasks cover three promises: retained spec
  Understanding (`paraphrase-understanding-record`), a debug record with
  reproduction and root-cause evidence (`debug-reproduction-record`) and a
  review artifact for a shared-contract change
  (`review-artifact-for-contract-change`). They check produced artifacts only:
  file presence cannot prove reproduction happened before a fix, and a written
  reviewer field cannot prove independence or conversation quality. Transcript
  and reviewer-independence grading is rejected (spec 193): the suite grades
  produced artifacts only and stays honest about what those checks prove —
  reading transcripts stays a review aid, not a scored dimension.
- Make each task unambiguous and record its `reference` solution/approach; prove
  graders accept a valid outcome (grader semantics are covered by
  `harness/tests/agentEval.test.ts`, and every task must carry a `reference`).
- Grade the outcome, not the path. Pin grader scripts/config in tasks that run
  them, and add outcome checks for helper behaviour instead of trusting an
  agent-authored test alone. Read **transcripts** before trusting any score; a
  0% pass rate usually means a broken or ambiguous task.
- Run multiple trials for nondeterministic behaviour; report pass@1, pass@k
  (`1 - C(n-c,k)/C(n,k)`, unbiased at-least-one-pass estimator for integer
  `1 <= k <= n`, else `n/a`) and pass^k (`C(c,k)/C(n,k)`, all k succeed).
- Isolation is per-trial git worktrees at a pinned base, not an OS sandbox:
  trials link the main checkout's `node_modules` and the agent runs with host
  filesystem access. Use a restricted agent or container for untrusted evals.
- Keep the suite healthy: review tasks/grader bugs, graduate saturated
  capability tasks into regression, and confirm rubric judges against human
  labels periodically.
