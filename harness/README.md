# Agent harness

Everything that guides, constrains or records AI agent work on Flow lives here (ADR 0019). App code is in `src/`. App build, package and release scripts are in `scripts/`. `AGENTS.md` at the repo root is the entry point and points into `docs/` here. For a plain-language explanation of the whole system, read [HARNESS.md](HARNESS.md).

## Feature lifecycle

| Step | Command | Does |
|---|---|---|
| Start session | `npm run session:start` | Prints `state/STATE.md`, branch notes and the `state/feedback/` digest (recent rows, repeated check-ids as graduation candidates), then removes finished worktrees from earlier sessions |
| Start feature | `npm run feature:start -- <name>` | Creates `.opencode/worktrees/<name>` from `develop`, records the owning spec (`--spec` or a matching spec folder), links or installs `node_modules`; then `cd` into it |
| Gate | `npm run gate` | Stamped clean HEAD returns immediately without the queue; otherwise waits in the repo-wide FIFO lifecycle queue, rechecks the stamp inside, runs the required levels for the changed paths (documentation tier for docs-only changes, including `lint:review`) into one log in `tmp/` and stamps the clean HEAD with results, tier and platform |
| Finish | `npm run feature:finish` | Waits in the repo-wide FIFO lifecycle queue, runs the gate if HEAD is unstamped (reusing the finish hold through its matching token), merges into `develop`, appends the cost row to the owning spec's `cost.md`, tests there, cleans up the worktree/branch and pushes; queue state lives in `<git-common-dir>/flow-lifecycle-queue/v1/` (ADR 0038) |
| Leave | `cd` to the main checkout | The finish already removed the directory |
| End session | Write `state/handoffs/<date>-<branch>.md` on the branch; curate `state/STATE.md` on `develop` only when live Now/Next changes | Leaves the handoff the next session reads |

Flags, hook details and failure handling: `WORKFLOW.md § Branching and worktrees`; gate levels: `config/validation.json`.

## Refactor wave chain

Ordered architecture refactor waves and multi-phase spec phases live in `harness/config/waves.json`; an entry with a `tasks` list is a spec phase restricted to those task ids. They run one at a time in fresh worktrees through `npm run wave:next` / `npm run wave:finish -- <wave-id>` with `.opencode/agents/flow-wave.md` (ADR 0019), chained without the owner so a phase boundary never pauses the work. `wave:finish` holds the same repo-wide FIFO lifecycle queue (`git-common-dir/flow-lifecycle-queue/v1/`, ADR 0038) through its child finish, manifest commit and push, and hands its random ownership token to the child; `wave:next` holds it only for the manifest/start/push critical section. Standalone `npm run gate` shares that queue on a stamp miss and skips it on a stamped HEAD. Commands, flags, statuses and failure handling: `WORKFLOW.md § Refactor wave chain`.

## Layout

| Path | Holds |
|---|---|
| `bin/` | Entry points: `start-feature`, `gate`, `finish-feature`, `chain-next`, `wave-finish`, `session-start`, `clean-worktrees`, `agent-cost`, `install-git-hooks`, `spec-new` (scaffold spec/plan/tasks/checklist), `adr-new` (scaffold the next ADR and refresh the index/catalog), `acceptance` (`new` scaffolds mockup spec + manifest + checklist under the spec and copies the mockup into it, `verify`, `check`), `agent-eval` (`list`, `check`, `grade`, `run` the tracked agent eval suite), `docs-delta` (what changed since the last docs refresh, for the `flow-docs` skill), `check-review-model` (reviewer model preflight) |
| `lib/` | Their logic, pure where possible (including `waveQueue.js`, `waveRunner.js`, `reviewPolicy.js` and `reviewerModel.js`) |
| `checks/` | Guardrail lints that `npm run lint:all` runs (`lint-architecture`, `lint-docs`, `lint-specs`, `lint-message-contracts`, …) plus `lint-review`, a gate level that requires a `review.md` metadata block covering risky diffs |
| `checks/baselines/` | Shrink-only ratchet baselines (ADR 0012) |
| `gen/` | Generators of agent-facing files: `DESIGN-TOKENS.md`, the ADR index/catalog and the skill generated blocks |
| `evals/` | Tracked agent eval suite: task definitions, rubrics and suite README (`specs/187-agent-evals/` records runs/transcripts); `npm run eval:agent` |
| `docs/` | The agent guide: `ARCHITECTURE`, `ABSTRACTIONS`, `RECIPES`, `TESTING`, `WORKFLOW`, `DESIGN`, `ACCEPTANCE`, … |
| `docs/adr/` | Every ADR — app and harness — in one number sequence with the generated index and `docs/adr/adr-catalog.tsv`; `npm run adr:new -- <name>` scaffolds the next |
| `state/` | `STATE.md` (curated Now/Next, edited on `develop`), `handoffs/` (one file per session), `feedback/` (one file per run's feedback row), `branches/` (per-branch notes) |
| `githooks/` | Tracked git hooks. `npm install` runs `install-git-hooks`, which points `core.hooksPath` here |
| `config/` | `validation.json` (required gate levels per changed path and the documentation tier), `waves.json` (the ordered wave and spec-phase manifest; empty when nothing is queued) |
| `tests/` | Jest tests of the harness itself |

Host-mandated files stay where agents look for them: `AGENTS.md`, `.opencode/agents/` (unattended `flow-wave`; pinned `flow-reviewer` and `flow-spec-reviewer`), and `.agents/skills/` (portable Flow development-workflow skills: `flow-assess`, `flow-build`, `flow-debug`, `flow-docs`, `flow-release`, `flow-review`, `flow-ui`). Upstream GitHub Spec Kit integration files live under `.specify/` and its generated skills under `.agents/skills/speckit-*`; pre-spec assessment artifacts live under `.specify/assessments/<slug>/`. `.opencode/skills/` holds only the generated dogfood copies of bundled product skills; `skills-lock.json` is empty so `lint:docs` scans every Flow-owned skill and skips vendored and upstream Spec Kit skills.

## Changing the harness

- A new script goes in `bin/`, with its logic in `lib/` and a test in `tests/`. Add an `npm run` alias in `package.json` if agents call it.
- A new guardrail goes in `checks/` and into `lint:all` (or the gate's `always`/`documentation.levels` when it must run after review, like `lint:review`). Cite its rule id in `AGENTS.md § Invariants`.
- Specs and intermediate artifacts go under `specs/<NNN>-<name>/`; only logs, caches and worktree scratch go in `tmp/` (`WORKFLOW.md § Spec lifecycle`). Agent eval tasks live in `harness/evals/tasks/` and are validated by `harness/tests/agentEval.test.ts` and `npm run eval:agent -- check`.
- Change agent-facing rules in `docs/` and `AGENTS.md` together. `lint:docs` resolves every path they name.
