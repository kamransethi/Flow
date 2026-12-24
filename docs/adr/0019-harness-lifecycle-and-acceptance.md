---
id: "0019"
title: "Agent harness, feature lifecycle, waves and acceptance"
status: active
date: "2026-11-14"
amendedBy: ["0022", "0025", "0027", "0029", "0033", "0034", "0035"]
---

# ADR 0019 — Agent harness, feature lifecycle, waves and acceptance

## Rule

**Harness folder.** Everything that guides, constrains or records AI agent work lives under `harness/`. Nothing for the agent workflow stays in `scripts/` or `docs/`. `scripts/` builds, packages, vendors and releases the app.

| Path | Holds |
|---|---|
| `harness/README.md` | Map of the harness and the lifecycle commands |
| `harness/bin/` | Entry points: `start-feature`, `gate`, `finish-feature`, `session-start`, `clean-worktrees`, `agent-cost`, `install-git-hooks` |
| `harness/lib/` | Their logic (pure where possible; tested) |
| `harness/checks/` | The guardrail lints that `npm run lint:all` runs, with `baselines/` (shrink-only, ADR 0012) |
| `harness/gen/` | Generators of agent-facing files (`DESIGN-TOKENS.md`, skill blocks) |
| `harness/docs/` | The agent guide that `AGENTS.md` points into |
| `docs/adr/` | Every ADR — app and harness — in one shared number sequence with the generated index and catalog (ADR 0029) |
| `harness/state/` | `STATE.md`, `handoffs/`, `feedback/`, `branches/` |
| `harness/githooks/` | Tracked git hooks; `core.hooksPath` points here |
| `harness/config/` | Rates, waves and other harness settings |
| `harness/tests/` | Jest tests of the harness itself (Jest `roots` includes `harness/`) |

Host-mandated locations stay where agents look for them: `AGENTS.md`, `.opencode/agents/`, `.agents/skills/` (portable Flow development skills, ADR 0035), `.opencode/skills/` (bundled product-skill dogfood copies) and `.specify/` (GitHub Spec Kit integration and pre-spec assessments).

**State and cost.** Every agent session starts from the written state and every finished feature goes through one script that records its cost and cleans up.

- `harness/state/STATE.md` is the project's curated live handoff (Now, Next, Blockers, Open questions; under 40 lines), edited on `develop` only. Per-session detail lives in `harness/state/handoffs/<date>-<branch-slug>.md` written on the branch (ADR 0034). Work on a branch is described in `harness/state/branches/<branch>.md` (slashes become `-`), which the branch rewrites and `finish-feature.js` deletes on merge.
- `node harness/bin/session-start.js` prints `STATE.md`, the recent handoffs, the feedback digest, the branch notes and the worktree cleanup plan. OpenCode sessions run it first (`AGENTS.md`).
- `node harness/bin/agent-cost.js` measures a branch from OpenCode's local session database (`~/.local/share/opencode/opencode.db`): sessions whose `directory` is the worktree, with their recorded cost and token totals. Read-only; nothing is sent anywhere.
- `node harness/bin/finish-feature.js` from the feature worktree: refuses if the worktree or `develop` is dirty or no spec is associated with the branch, merges into `develop` (fast-forwards it when no checkout has it), then appends the run's cost row to the owning spec's `cost.md` and deletes the branch notes in one commit on `develop` (on the branch when no checkout has `develop`), runs `npm test` there, then removes every finished worktree (ADR 0029).
- `harness/state/feedback/` is the append-only harness self-evaluation (ADR 0034): the finishing agent adds one fragment file per run (date, spec, friction note or `none`, optional proposed fix); repeated friction graduates into `STATE.md` Next or a fix spec.

**Feature lifecycle.**

1. `node harness/bin/start-feature.js <name>` creates `.opencode/worktrees/<name>` from `develop` (never `main`, never the current HEAD), links the main checkout's `node_modules` when `package-lock.json` matches (else runs `npm ci` there), and records the owning spec in the worktree's own git dir (`flow-feature.json`, inferred from a matching spec folder or given with `--spec`).
2. `node harness/bin/gate.js` (`npm run gate`) runs `build:debug` then `precommit` into one log and stamps the clean HEAD it passed on (in the worktree's git dir).
3. `node harness/bin/finish-feature.js` runs the gate unless the stamp matches HEAD, then merges, does the state/cost work above, runs `npm install` and `npm test` on `develop` when the merge brought new base commits (a fast-forward reuses the gate's test run), cleans up and pushes `develop` to `origin` (ADR 0033). It removes the feature's own worktree too. When the shell was inside that worktree it says so, and the agent leaves it (`cd` back to the main checkout).

**Cleanup.** `node harness/bin/clean-worktrees.js [--apply]` removes a linked worktree only when its branch is merged into `develop`, it is clean, unlocked, has a commit of its own and holds no ignored files beyond build output and scratch (`REGENERABLE` in `harness/lib/worktreeCleanup.js`). Build output includes nested outputs such as the Playwright harness bundle and the VitePress dist. Never `--force`; a branch ref is deleted only while `develop` contains its commit (`git branch -d` would check against HEAD, which may be another branch). `session-start.js` removes finished worktrees of earlier sessions and never removes the one it runs in; a locked worktree is kept until unlocked.

**Hooks.** `install-git-hooks.js` (npm `prepare`) sets `core.hooksPath=harness/githooks`. The path is relative, so each worktree runs its own tracked hooks.

**Refactor waves.** Architecture refactor waves declared in `harness/config/waves.json` run one at a time, each in its own worktree and fresh top-level OpenCode session, and advance only when the normal feature lifecycle succeeds.

- `harness/config/waves.json` sets `base` (`develop`) and the agent (`flow-wave`) and lists waves in order (`id`, `title`, worktree `name`, `branch`, `spec`, `plan`, `status`, optional `model`); `waves` is an empty list when no waves are queued. `status` is one of `pending`, `running`, `done`, `failed` and is owned by the wrapper; agents never edit the manifest.
- `npm run wave:next` (`harness/bin/chain-next.js` -> `harness/lib/waveRunner.js`) runs under `tmp/wave-chain.lock` in the main checkout on the manifest's base branch (`develop`). It marks the next pending wave `running`, commits the manifest on the base, creates the worktree through `harness/bin/start-feature.js` with the wave's `spec`, and launches a detached `opencode run --agent flow-wave --auto --title "<id>: <title>" [--model <model>] --file <plan> "<kickoff>"` in that worktree. The wave id and repo root are passed in `FLOW_WAVE_ID` and `FLOW_WAVE_REPO`; stdout/stderr go to `tmp/waves/<id>.log`.
- `.opencode/agents/flow-wave.md` is the unattended primary agent. Its permissions deny force-pushes, `--no-verify`, hard resets, `.env`/`CREDENTIALS.env` access, `feature:finish`, `wave:next`, and manifest edits (ADR 0033 allows pushing `develop` after verified commits). It implements only its spec and plan, sets the spec to `Implemented (YYYY-MM-DD)`, commits, runs `npm run gate`, then runs `npm run wave:finish -- <id>` once.
- `npm run wave:finish -- <id>` (`harness/bin/wave-finish.js`) delegates to `harness/bin/finish-feature.js` (`finishFeature`: gate, merge into `develop`, cost row on `develop`, tests there, cleanup). Only exit code 0 marks the wave `done` (committed on the base) and starts the next pending wave, respecting `--max-waves` and `--no-next`. A non-zero finish marks the wave `failed`, keeps the worktree, and stops the chain; rerunning `wave:finish -- <id>` after a fix retries that wave.
- A `pending` wave cannot be finished, a `done` wave is a no-op, and an out-of-order or failed wave blocks later waves until resolved. `--dry-run` and `--only <id>` preview and guard selection without changing state. Manifest commits are made on the base before/after the wave so `finish-feature`'s clean-base check holds.

**Mockup-first acceptance.** A promised mockup HTML is never handed to the owner without a spec and a frame acceptance checklist created first.

- `npm run mockup:new -- <name> --html <path>` extracts every `<section data-screen>` frame plus its visible chrome elements and writes `specs/<NNN>-<name>/spec.md`, `specs/<NNN>-<name>/acceptance/<name>.frames.json` and `specs/<NNN>-<name>/acceptance/<name>.md` in one step (ADR 0029).
- Every checklist row names the owning production surface (existing repo path), concrete change, focused check, committed screenshot and status, and has a `### <frame>` required-items checklist. The rows must match the frame manifest exactly and every frame must have a `## Frame requirements` section in the linked spec.
- A `complete` row requires a non-Draft spec, every required item checked, a runnable check that exits 0, an existing screenshot whose SHA-256 matches, and production-surface file hashes recorded by `npm run acceptance:verify -- <file>`. Editing any surface file, required item, change or screenshot after verification fails `npm run lint:acceptance` until verify is rerun.

## Enforcement

`harness/tests/` covers every harness rule: `cleanWorktrees.test.ts` (nested build output, locked worktrees), `agentCost.test.ts`, `sessionStart.test.ts`, `finishFeature.test.ts` (temporary git repositories; gate before merge), `gate.test.ts`, `startFeature.test.ts`, `waveQueue.test.ts` (manifest validation, ordering and the OpenCode arguments), `waveRunner.test.ts` (launch, lock handling, worktree creation through the real `start-feature`, finish success/failure transitions, `--max-waves`, `--only`, auto-advance), `waveCli.test.ts` (argument parsing, wave-id resolution and outside-git errors), `acceptance.test.ts` (extraction, scaffolding, drift and stale hashes). `lint:docs` resolves harness paths and other paths in the agent guidance. `harness/checks/lint-acceptance.js` runs in `lint:all` and `npm run gate`; `harness/docs/ACCEPTANCE.md § The rule` is the guide. Writing branch notes is review only; the folder rule itself is review only.

## Why

Sessions re-explored what the last one already knew, cost was known only from one bad session, and finished worktrees piled up under `.opencode/worktrees/` while the gate depended on a sentence in `AGENTS.md`. One script per step makes the record, the gate and the cleanup the default instead of a memory test, and per-branch notes keep parallel worktrees from conflicting on one `STATE.md`. Harness files had been spread across `scripts/`, `docs/`, `.github/` and `src/__tests__/`, mixed in with app code; keeping them together keeps the guardrail lints with the docs that cite them, and tracked hooks in a relative path stop `.git/hooks` copies going stale. Refactor waves are dependent changes that must not share a growing session context; letting the wrapper decide success through the existing gate, cost, merge and test lifecycle means a chain cannot advance on an unmerged or red tree. Twice a promised mockup frame shipped with visible drift while the checklist was only a name list without requirements; itemised requirements and hashes that are invalidated by production edits catch the miss at the gate.

## Consequences

- Cost covers what OpenCode records on this machine. A session that touched two branches counts in full toward both. Sessions are matched by worktree directory, so work done in the main checkout is not attributed to a feature branch.
- The `npm run` names did not change when files moved; branches made before the move get the new paths when they merge `develop`, and a conflict in a moved file resolves to the `harness/` copy. A worktree on an older branch has no `harness/githooks/` until it merges `develop`.
- The finish runs the full gate when no stamp matches, which takes several minutes; run `npm run gate` once after the last commit and the finish skips it.
- OpenCode runs `session-start.js` at the start of a session because `AGENTS.md` says to.
- Waves need OpenCode installed; `FLOW_OPENCODE_BIN` overrides discovery (Windows npm global path is checked). The main checkout must be on `develop`. Each wave adds its merge and cost commits through the existing lifecycle. On Windows a process whose cwd is the worktree can leave a merged worktree in place; the next `session:start` or `wave:finish` cleanup removes it without blocking the chain.
- After a `start-feature` or launch failure, remove the leftover worktree (if any) and reset that wave to `pending` in the manifest before rerunning `wave:next`; after a `finish` failure, fix the committed worktree and rerun `wave:finish -- <id>`. No force-push, rebase or status bypass is part of the chain.

## Alternatives rejected

- One shared `STATE.md` edited on every branch: conflicts on every parallel merge.
- OpenTelemetry export for cost: needs a collector for one script that reads a local database.
- Removing every merged worktree at session start: a fresh worktree branched from `develop` looks merged, and another session may be using it.
- Keep the lints in `scripts/`: splits the mechanical half of the agent guidance from the docs that cite them.
- A `--skip-gate` flag on finish: agents would use it; the stamp gives the same speed and still proves the gate ran on exactly what gets merged.
- Let the agent host remove the worktree: it would skip the cost row, the merge test and the branch-ref safety checks.
- One long session for all waves: context grows and compacts, losing earlier decisions and raising cost quadratically.
- Let each agent mark its own status and start the next wave: self-reported success skips the gate/merge/test authority and can loop on failure.
- A CI or script-only loop without the harness lifecycle: the gate, cost row and worktree cleanup already live in `harness/lib/finishFeature.js`; duplicating them would drift.
- Keep the permissive checklist-only mockup rows: no requirement to record what the frame promised, and stale evidence survived surface edits.
- Install an external Superpowers plugin or replace the lifecycle with it: the harness stays self-contained for every agent and CI checkout, while adapted in-repo practices live in Flow-owned skills (ADR 0027).

