# Implementation Plan: phase-chain

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-22

## Approach

- One mechanism, one field: `tasks` on a `harness/config/waves.json` entry marks a spec phase. The queue validates it (`T\d+`, unique, non-empty), the kickoff message names the task range, and everything downstream (lock, worktree via `start-feature --branch <entry.branch> --base develop --spec <spec dir>`, detached `opencode run --agent flow-wave --file <plan>`, `wave:finish` merge + auto-next + stop-on-failure) is reused unchanged from `harness/lib/waveRunner.js`.
- `.opencode/agents/flow-wave.md` gains phase rules for `tasks` entries: only the listed task ids are implemented and checked; the phase review is appended as a `## <phase id>` section of the owning spec's `review.md`; `spec.md` status advances to `Implemented` only when no unchecked task remains in the spec (the final phase); exactly one bounded `flow-review` reviewer may be dispatched when a mandatory trigger applies; a final phase whose tasks name `develop`-side runs performs them from the main checkout after `wave:finish` (its worktree is gone).
- The rule fix rewrites the paragraph `harness/docs/WORKFLOW.md § Branching and worktrees` added by spec 199 ("A multi-phase spec (one worktree per phase) runs **one session per phase** …") into the chained form, and extends `§ Refactor wave chain`, `AGENTS.md`'s Refactor-waves paragraph, `harness/HARNESS.md` and `harness/README.md` with the same wording. `.agents/skills/flow-build/SKILL.md` gains the matching Finish-step sentence.
- Spec 198 Phases B–D are enqueued as the three `pending` entries from FR-007. After the gate and `feature:finish`, start the chain from the main checkout: `npm run wave:next -- --dry-run`, then `npm run wave:next`.

## Architecture and contracts

- Harness-only change: no runtime (`src/`) code, no message types, no persisted app state. The manifest (`harness/config/waves.json`) gains an optional validated field; the queue's state machine, lock and failure semantics are untouched.
- The build runs as a normal feature worktree: `npm run feature:start -- phase-chain --spec specs/200-phase-chain` from the main checkout on `develop`, implement, focused Jest, mandatory `flow-review` (touches `harness/` and `.opencode/agents/`), `npm run gate`, `npm run feature:finish`.

## Files and layers

- `harness/lib/waveQueue.js` — validation + `kickoffMessage` (pure; tested in `harness/tests/waveQueue.test.ts`).
- `.opencode/agents/flow-wave.md` — agent rules (contract asserted in `harness/tests/factorySkills.test.ts`).
- `harness/docs/WORKFLOW.md`, `AGENTS.md`, `harness/HARNESS.md`, `harness/README.md`, `.agents/skills/flow-build/SKILL.md` — rule fix (asserted in `harness/tests/factorySkills.test.ts`; `lint:docs`).
- `harness/config/waves.json` — enqueue (contract test reads the repo manifest through `queue.parseManifest`).
- `harness/tests/waveRunner.test.ts` — one `runNext` phase-entry launch test.

## Risks and out of scope

- A headless phase dispatching the `flow-review` subagent is new usage; if the runtime cannot dispatch subagents unattended, the phase agent reports the failure and the chain stops with the worktree kept — the same recovery as any failed phase (`npm run wave:finish -- <id>` after fixing). No silent pass: `flow-review` is mandatory for trigger-touching phases per `AGENTS.md`.
- A phase that runs long gates can hit the documented Windows smoke port flake; the phase agent reads `harness/state/STATE.md` first (flow-wave.md Read step) and applies the `FLOW_PW_PORT=4399` retry decision.
- The repo-manifest contract test must accept `pending`, `running` and `done` statuses: `wave:next` rewrites the current entry to `running` before its worktree exists, so a phase session's own full-Jest gate sees its own entry as `running` (and later phases see earlier entries as `done`). A fixed `pending` assertion would deadlock the chain at Phase B.
- The chain commits manifest status changes on `develop`; while a chain runs, keep the main checkout on `develop` (the runner asserts this) and let `finish-feature` own merges, as with waves today.
- Out of scope: `phase:*` aliases, runner state-machine changes, spec 198 task content, outside frameworks, new ADR.
