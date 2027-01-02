# Workflow — Flow: setup, branching, releases

> **How to set up, build, branch and ship.**
> **Read when:** setting up, running, branching, delegating work, committing,
> writing an ADR, packaging or releasing. Process reference, not per-task reading.

**Sections:**
[Prerequisites and setup](#prerequisites-and-setup) ·
[Running the extension](#running-the-extension) ·
[Commands](#commands) ·
[Git hooks](#git-hooks) ·
[Build commands](#build-commands) ·
[Code standards](#code-standards) ·
[Architecture lint](#architecture-lint) ·
[Agent token budget](#agent-token-budget) ·
[Branching and worktrees](#branching-and-worktrees) ·
[Commit convention](#commit-convention) ·
[Spec lifecycle](#spec-lifecycle) ·
[Architecture Decision Records](#architecture-decision-records) ·
[Packaging](#packaging) ·
[RC hand-test checklist](#rc-hand-test-checklist) ·
[Releasing](#releasing)

## Prerequisites and setup

| Requirement | Version    | Notes                          |
| ----------- | ---------- | ------------------------------ |
| Node.js     | 20+ LTS    | Required for build tooling     |
| npm         | 10+        | Bundled with Node 20           |
| VS Code     | 1.95.0+    | Extension host for development |
| Git         | any recent | —                              |
| Python      | 3.11+      | Runs `.specify/scripts/python` for GitHub Spec Kit |
| uv          | any recent | Runs `uvx --from specify-cli==1.5.1 specify` without a global install |

```bash
git clone https://github.com/kamransethi/Flow.git
cd Flow
npm install          # the prepare script installs the git hooks (see Git hooks)
```

## Running the extension

```bash
npm run watch:debug       # watch mode — auto-rebuild on change (recommended)
npm run build:debug       # one-off debug build
```

Press **F5** (Run → Start Debugging) to open an Extension Development Host
window with the extension loaded from `dist/`. Open any `.md`, right-click →
**Flow → Open in Flow editor**.

After a change:

| Changed                                                             | Reload with                                                  |
| ------------------------------------------------------------------- | ------------------------------------------------------------ |
| Extension host (`src/extension.ts`, `src/editor/`, `src/features/`) | **Cmd/Ctrl+Shift+F5** to restart the host                    |
| Webview (`src/webview/`)                                            | Close and reopen the `.md`, or **Developer: Reload Webview** |

**Debugging:** extension host logs at View → Output → **Flow** (plus
"Flow: <Feature>" channels for subprocess output such as "Flow: Plugins");
webview DevTools via **Developer: Open Webview Developer Tools**; verbose
logging via `flow.developerMode: true`.

## Commands

The cheat-sheet. Gates and which one to run when: [TESTING.md](TESTING.md)
§ Verification gates.

| Command                                             | Use for                                                                                                                                                                                                                                    |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run gate`                                      | Stamped clean HEAD returns without the queue; otherwise waits in the repo-wide FIFO lifecycle queue, rechecks the stamp inside and runs required levels from `harness/config/validation.json`: `build:debug`, `lint:all`, Jest, Playwright `@smoke`, E2E `@smoke`, plus `test:visual` for `src/webview/` or `src/shared/` changes, stamping HEAD with per-level results and platform |
| `npm run precommit`                                 | `lint:all` + all Jest (the lint/Jest part of the gate)                                                                                                                                                                                     |
| `npm run precommit:fast`                            | `lint:all` only, no Jest (iterating on lint/arch/CSS)                                                                                                                                                                                      |
| `npm test -- path/to/file.test.ts`                  | One Jest file                                                                                                                                                                                                                              |
| `npm run build:debug`                               | Must compile; also what F5 loads                                                                                                                                                                                                           |
| `npm run test:playwright` / `test:playwright:smoke` | Browser harness (full / `@smoke`)                                                                                                                                                                                                          |
| `npm run test:visual`                               | Layout / CSS screenshot diffs against this platform's baselines                                                                                                                                                                            |
| `npm run test:e2e -- <spec>`                        | Menus, shortcuts, clipboard, activation, save (Windows and macOS; `FLOW_VSCODE_PATH` overrides VS Code discovery)                                                                                                                          |
| `npm run test:e2e:smoke`                            | Mandatory `@smoke` E2E subset run by the gate                                                                                                                                                                                              |
| `npm run gate:release`                              | Release gate: `lint:all`, `build:debug`, Jest, full Playwright, full E2E                                                                                                                                                                   |
| `npm run spec:new -- <name>`                        | Scaffold `specs/<NNN>-<name>/` with `spec.md` (FR/AC), `plan.md`, `tasks.md` and `checklist.md`; durability starts here, not in `tmp/`                                                                                                     |
| `npm run mockup:new -- <name> --html <path>`        | Extract mockup frames, copy the mockup HTML into `specs/<NNN>-<name>/`, and create the spec, frame manifest and itemised acceptance checklist before UI work                                                                               |
| `npm run eval:agent -- list\|check\|grade\|run`     | Agent eval suite (`harness/evals/`): list tasks, validate tasks, grade a tree, or run isolated trials and write results/transcripts under `specs/187-agent-evals/runs/`                                                                    |
| `npm run acceptance:verify -- <file>`               | Run complete-row checks; write screenshot, required-item and production-surface hashes to the evidence file                                                                                                                                |
| `npm run lint:acceptance`                           | Gate check for spec/manifest coverage, required items, stale surfaces/screenshots and evidence (part of `lint:all`)                                                                                                                        |
| `npm run generate:settings-schema`                  | After editing `config/settingsRegistry.ts`                                                                                                                                                                                                 |
| `npm run generate:command-palette`                  | After adding or changing a `palette` entry in `shared/editorCommandMeta.ts` (`lint:arch` checks it)                                                                                                                                        |
| `npm run generate:skills`                           | After changing `syntaxRegistry.ts` or a skill under `skills/`; rewrites generated blocks and `.opencode/skills/` copies (`skillSections.test.ts` checks it)                                                                                |
| `npm run generate:design-tokens`                    | After changing a token file; rewrites `harness/docs/DESIGN-TOKENS.md` (`lint:design-tokens-doc` checks it)                                                                                                                                 |
| `npm run wave:next`                                 | Starts the next pending refactor wave in a fresh OpenCode session; `-- --dry-run` previews, `-- --only <id>` guards, `-- --max-waves <n>` caps                                                                                             |
| `npm run wave:finish -- <wave-id>`                  | Finishes a wave through `finish-feature` and advances the chain on success                                                                                                                                                                 |
| `npm run lint:arch` / `lint:css` / `lint:dead-code` | Structural / design-token / knip rules                                                                                                                                                                                                     |
| `npm run lint:docs` / `lint:specs` / `lint:evals`   | Inline agent-doc pointers and scripts resolve / spec workflow, status and traceability are valid / agent eval tasks are valid                                                                                                              |
| `codegraph status`                                  | Is the local CodeGraph index present and fresh (`codegraph sync` refreshes it; optional — skip and use `rg` when absent)                                                                                                                  |
| `npm ci --ignore-scripts`                           | Fresh git worktree bootstrap (TESTING.md worktree gotcha)                                                                                                                                                                                  |

## Git hooks

Installed by the `prepare` script (`harness/bin/install-git-hooks.js`): it sets
`core.hooksPath=harness/githooks`. The path is relative, so every worktree runs the
tracked hooks of its own checkout; nothing is copied and nothing goes stale. A
worktree bootstrapped with `npm ci --ignore-scripts` still gets the hooks.

| Hook       | Runs                                                                                                                                                                                                                                                                                                                                                   |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| pre-commit | ESLint on staged `.ts/.tsx`, `lint:css`, `lint:arch`, `lint:untracked-imports`, `lint:encoding` (staged) only. No Jest, no dead-code, no message-contract checks                                                                                                                                                                                       |
| pre-push   | On `main`, `release`, `release/*`: `npm run gate:release` (`lint:all`, `build:debug`, Jest without coverage, full Playwright, full E2E), skipped when the last gated commit differs only by `CHANGELOG.md` / `package*.json`. `npm run release -- --gate-only` writes the same stamp, so one run serves both. On `develop` and other branches: nothing |

A green hook is **not** a green gate: run `npm run precommit` yourself.

## Build commands

| Command                                                                        | What it does                                                                                                                                                   |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run build:debug`                                                          | Debug build with source maps                                                                                                                                   |
| `npm run build:release`                                                        | Minified release build + round-trip tests + verification                                                                                                       |
| `npm run build:release:no-test`                                                | Release build without the round-trip tests (gates run locally before tagging; run them yourself)                                                               |
| `npm run watch:debug`                                                          | Watch mode                                                                                                                                                     |
| `npm run build:extension:debug` / `build:webview:debug` / `build:side-bundles` | Single bundle                                                                                                                                                  |
| `npm run build:analyze`                                                        | Bundle size analysis (HTML report)                                                                                                                             |
| `npm run verify-build`                                                         | Checks critical symbols weren't tree-shaken. **Release builds only**: it rejects `.map` files, so it always fails after `build:debug`; `build:release` runs it |

## Code standards

- **TypeScript strict mode** — all options on, including `noUnusedLocals` and
  `noImplicitReturns`.
- **No** `as any` without explicit justification. Search your diff for it before
  claiming done.
- **No** `@ts-ignore` — fix the type instead.
- **ESLint + Prettier**, zero warnings (`--max-warnings 0`). `npm run lint:fix`
  auto-fixes formatting.
- **Windows file edits**: never round-trip tracked files through PowerShell
  `Get-Content`/`Set-Content` (their default encodings corrupt UTF-8 and add
  BOMs). Use the edit tool, or .NET `[IO.File]::ReadAllText`/`WriteAllText` with
  `new UTF8Encoding($false)`. `lint:encoding` (pre-commit, staged) fails a
  changed text file containing U+FFFD or a UTF-8 BOM its base version lacked.

### Host shell rules

Factory hosts run Windows PowerShell 5.1 (SHITBOX) or a POSIX shell (APPSERV,
macOS). POSIX habits cost calls in every spec 202 session (see
`specs/209-harness-friction/assessment.md`):

- Prefer the read/grep tools over shell and avoid `sed`, `head`, `wc` and
  `grep`; pass globs as `rg -g '<glob>'` — never a bare `*.ts` argument.
- On PowerShell there is no `&&`: chain commands with `;`; on a POSIX shell
  normal shell syntax works.
- `rg` with no matches exits 1; that is an empty result, not an error.
- A successful PowerShell `git commit` can still print NativeCommandError
  noise when a hook or Node writes to stderr; re-check with `git log -1` only
  when the command itself failed. The pre-commit hook sets `NODE_NO_WARNINGS=1`
  so Node warnings never reach stderr.
- The full `npm run gate` runs 6–10+ minutes on Windows: redirect its output to
  a log in the worktree `tmp` directory and let it run in the background
  instead of assuming a 10-minute tool timeout.

## Architecture lint

`npm run lint:arch` (`harness/checks/lint-architecture.js`) enforces the structural
boundaries in AGENTS.md § Invariants (plus import-graph layering, config-read
bypass, settings-registry parity, duplicate-utility bans, mark parity;
`container-format-agnostic`: no format-name checks or private markers like
`data-ironcalc-embed` in `LinkedContentNode.ts`; `webview-custom-event-literal`:
CustomEvents go through `ExtensionEventMap`; `feature-barrel-self-import`) and
runs inside `npm run precommit`. **The script is the source of truth**: run
it rather than reasoning about which rules exist.

Rules with pre-existing violations use a ratchet baseline,
`harness/checks/baselines/architecture-baseline.json`: listed edges are tolerated, new ones fail,
and an entry that no longer occurs fails as stale — **remove baseline entries as
you fix them; never add one to an existing rule.** A new rule ships its
initial baseline (ADR 0012). Rule tests run the linter against fixture trees
via `LINT_ARCH_ROOT` and `LINT_ARCH_RULES` (see
`src/__tests__/architecture/layeringGuardrails.test.ts`).
Fix every violation before committing. Sibling checks, all run in parallel by
`npm run lint:all`: `typecheck` (tsc over `src` and `harness/tests`), `lint`
(ESLint + Prettier), `lint:css`, `lint:design-tokens-doc`,
`lint:phosphor-icons`, `lint:export-palette`, `lint:lm-tools`, `lint:arch`,
`lint:cycles`, `lint:message-contracts`, `lint:command-registration`,
`lint:docs`, `lint:specs`, `lint:acceptance`, `lint:evals`, `lint:untracked-imports`,
`lint:encoding`, `lint:test-waits`, `lint:ratchet-increase`, `lint:dead-code`. Shrink-only
baselines: `harness/checks/baselines/architecture-baseline.json`,
`harness/checks/baselines/design-tokens-baseline.json`.

## Agent token budget

Standing orders: `AGENTS.md § Token budget — subagents and workflows`. These rules apply to subagents and workflows.

Every tool call re-sends the agent's whole context, so an agent's cost grows with the square of its call count. A 2026-11-01 session cost $206: 94% in subagents, mostly 100–190-call agents re-reading 200–430K-token contexts.

| Rule                         | Do                                                                                                                                                                                                                                                                               |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Short agents                 | Scope each agent to finish in ~40 tool calls. Past that, hand off (below). Split big work into fresh agents.                                                                                                                                                                     |
| Briefs are the whole context | A fresh subagent gets the ~23K fixed prefix and your prompt, nothing else; compacting before a spawn saves nothing. Put goal, exact targets, what's ruled out, call cap, model and report format in the brief. No `fork` once your own context passes ~50K: it copies all of it. |
| Hand off, don't drift        | At ~40 calls or ~150K of content read, write `handoff-<task>.md` in the job `tmp/`: goal, decisions, ruled out, targets as `file:line`, done/committed, next, failing output trimmed. Commit, report the path, stop. The parent starts a fresh agent from that file.             |
| Short reports                | A subagent's report is re-read on every later parent call. Ask for ≤30 lines: findings as `file:line`, no pasted source or logs.                                                                                                                                                 |
| No nested fan-out            | A subagent spawns no agents unless its brief allows it; each one pays a cold prefix and a new staircase.                                                                                                                                                                         |
| Read narrowly                | Locate with `codegraph explore` or a narrow `rg -n`; read ≤150 lines at a time. Never `cat` whole files, several files, or `node_modules` bundles.                                                                                                                               |
| Quiet commands               | Send test, build and lint output to a file in the job `tmp/`; read `tail -40` or the failures only.                                                                                                                                                                              |
| Hand over targets            | Planning or spec legs output exact files, symbols and line ranges; pass them to the implementer so it doesn't re-explore.                                                                                                                                                        |
| Name the model               | Set `model` on every Agent call: `haiku` for search and inventory, `sonnet` for routine implementation, Opus only for architecture or hard fixes.                                                                                                                                |
| Scope fan-outs               | "Audit everything" starts with one Explore pass; dispatch agents only for areas with findings. State the expected agent count before a workflow or a 4+ agent fan-out.                                                                                                           |

## Branching and worktrees

Work happens on `develop` or in a worktree branched from it. **Never** branch
from `main`: it carries no TypeScript source.

```mermaid
stateDiagram-v2
    [*] --> develop
    develop --> worktree: branch for isolated work
    worktree --> green: npm run gate
    green --> develop: npm run feature:finish (merge, test, push, remove worktree)
    green --> worktree: failures — fix and re-run, do not merge
    develop --> release: flow-release skill preflights develop
    release --> tagged: scripts/release.mjs
    tagged --> [*]: GitHub Release + docs site + Marketplace/Open VSX

    note right of green
        Auto-merge to develop when both are green,
        then push develop to origin automatically.
        Never force-push.
    end note
    note right of release
        main is off-limits: never merge
        into it, never push to it.
    end note
```

The owner's working agreement: when finished worktree or branch work has
`npm run gate` green, merge it into `develop` and push `develop` to origin
without asking. No pull requests. Never force-push or rewrite history, and
`main` stays off-limits. If a gate fails, stop and report instead of merging.
A delegated agent merges only when its brief says so.

The lifecycle is three scripts (ADR 0019). Each does its own checks and
cleanup, so nothing depends on remembering a step:

| Step   | Command                           | Does                                                                                                                                                                                                                                                                                  |
| ------ | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Start  | `npm run feature:start -- <name>` | Worktree `.opencode/worktrees/<name>` from `develop`, records the owning spec (`--spec specs/<NNN>-<name>` or a matching spec folder), links the main checkout's `node_modules` when `package-lock.json` matches else `npm ci` (`--no-reuse-deps` forces `npm ci`). Then `cd` into it and make that directory the agent session Location (start the session there or move it; a shell `cd` alone does not move it) so reviewer artifact permissions and cost tracking use the worktree |
| Gate   | `npm run gate`                    | Checks the stamp first without the queue; on a miss waits in the same repo-wide FIFO lifecycle queue as finish, rechecks the stamp inside, then runs the required levels from `harness/config/validation.json` into one log in the job `tmp/`, prints a line per level and the last 40 lines of a failure, and stamps the clean HEAD with per-level results, tier and platform, releasing the queue in `finally` |
| Finish | `npm run feature:finish`          | Waits in the repo-wide FIFO lifecycle queue, gates unless the stamp matches HEAD (the internal gate reuses the finish hold through its matching token), merges into `develop`, adds the cost row to the owning spec's `cost.md` and removes branch notes on `develop`, `npm test` on `develop` when the base moved, removes the worktree and its branch, pushes `develop` to `origin`; releases the queue even on failure |

After the finish, leave the worktree: it is gone already, so `cd` back to the
main checkout. On Windows a worktree whose directory is the shell's cwd cannot
be removed; it stays registered and clean, and the next `session:start` or
`clean-worktrees.js --apply` removes it.

A multi-phase spec (one worktree per phase) runs **one session per phase**,
chained without the owner: each phase is one `tasks` entry in
`harness/config/waves.json`, started by `npm run wave:next` and finished by
`npm run wave:finish -- <id>`, which starts the next phase. A phase boundary
ends the session's context, never the work: an agent that lands a phase while
later-phase tasks remain unchecked starts the next chain entry (or continues
itself when no queue exists) instead of ending with "next phase, fresh
session". Stop only on a failure, a blocker, or an owner instruction.

Before the final commit and gate, the finishing agent writes one feedback
fragment `harness/state/feedback/<YYYY-MM-DD>-<slug>.md` holding one table row
(date, spec, friction or `none`, optional proposed fix); repeated friction
graduates into `STATE.md` Next or a fix spec, and `npm run session:start`
prints the recent rows plus any check-id repeated across rows as graduation
candidates. When a change kills a recorded friction, the owning spec's
`## Understanding` names that friction text, so search links the fix back to
the row it closes. A commit after the gate invalidates its stamp, and
`finish-feature.js` itself does not write that row.

`finish-feature.js` and standalone `gate.js` in detail (ADR 0038):

0. Cheap preflight (branch worktree, clean feature/base, spec association) runs
   before enqueue; the same checks rerun authoritatively inside the queue lock.
   Gate and finishes wait FIFO in `<git-common-dir>/flow-lifecycle-queue/v1/` (tickets
   in `tickets`, atomic owner claim in `owner.lock/owner.json`<!-- lint-docs-ignore -->, dead state
   moved atomically to `quarantine/`). Waiters log queue position, holder
   command/branch/PID/elapsed and their own wait; acquisition logs the wait
   duration. A duplicate live finish branch+base fails fast; a gate queues
   behind a finish or another gate on the same branch+base, and a finish queues
   behind a gate rather than duplicate-failing. A live holder is never stolen from
   (liveness is PID-based; PID reuse fails safe by waiting); corrupt metadata,
   unknown PID state and unwritable queue paths fail closed. The finish queue is
   held from before the gate through the push, and a standalone gate holds it
   from before its steps through release, both released in `finally` including
   failures. Ctrl-C while waiting removes the ticket and exits 130/143; while
   running it releases only after the work stops. Standalone gate checks the
   stamp before touching the queue (a valid stamp returns immediately without
   queue state) and rechecks it inside the queue, skipping steps if the HEAD
   became stamped while waiting. Its internal finish→gate call passes the
   acquired token/branch/base programmatically and reuses the hold only when it
   matches the live owner record; wrong or missing tokens never bypass.
   Standalone gate does not honour `FLOW_LIFECYCLE_QUEUE_TOKEN` or any bypass
   flag. There is no timeout, bypass, daemon or new dependency.
1. Refuses if the worktree has any change, if `develop` has uncommitted
   tracked changes, or if no spec is associated with the branch (the fix:
   `npm run spec:new -- <name>`, then finish with `--spec specs/<NNN>-<name>`).
   Then tell the user; commit those (message matching the
   diff) only if they agree. Never stash silently.
2. Runs the gate in the worktree unless `harness/lib/gate.js` finds a stamp
   for exactly this HEAD; when steps must run, the gate reuses the finish's
   queue hold through the matching owner token. A failure stops it before
   anything is merged.
3. `git merge --no-edit <branch>` in the `develop` checkout (not `--ff-only`,
   not a rebase); when no checkout has `develop`, fast-forwards it instead.
   The merge base is recomputed inside the lock, so a finish that waited for
   another release revalidates the moved base.
4. Appends the run's cost row to the owning spec's `cost.md` and deletes
   `harness/state/branches/<branch>.md`, in one commit on the `develop`
   checkout (on the branch when no checkout has `develop`), after the merge.
5. Runs `npm install` and `npm test` on `develop` unless the merge was a fast-forward with no new base commits (the gate already tested that tree). On failure it stops and keeps the worktree.
6. Removes every finished unlocked worktree and its branch: renamed into a
   sibling `.trash` directory (a Windows directory held as cwd refuses the
   rename harmlessly, leaving the registered worktree for the next cleanup),
   `git worktree prune`, branch deleted, then the trashed directory removed.
   Only merged, clean worktrees with a commit of their own, no live lock, and
   no ignored files beyond build output are removed (`REGENERABLE` and
   `REGENERABLE_PREFIXES` in `harness/lib/worktreeCleanup.js`); unregistered
   `.opencode/worktrees/<name>` leftovers without `.git` and stale `.trash`
   directories are swept too.
7. Pushes `develop` to `origin` (`harness/lib/gitPush.js`). A push failure keeps
   the local commits, exits non-zero and prints `git push origin develop` as the
   recovery step; it never force-pushes. The wave wrappers pass `--no-push` to
   `finish-feature` and push once after their manifest commits; `wave:next`
   pushes its start/failed manifest commits too, and a wave agent pushes
   direct develop-side tail commits itself.

Recovery of a stuck or corrupt queue: inspect
`<git-common-dir>/flow-lifecycle-queue/v1/owner.lock/owner.json`<!-- lint-docs-ignore --> and
`tickets`; a live PID is never taken over (wait for it), and a force-killed
owner/ticket is reclaimed automatically on the next attempt only when its PID
is dead. Corrupt metadata or an unknown PID fails closed: confirm the PID is
not a Flow gate/finish before moving that `owner.lock` or ticket directory/file
into `quarantine/` (`quarantine/` keeps the evidence), then rerun the command.
Old pre-Phase-2 worktrees still run their old unqueued `gate.js` and
`finish-feature.js`; during the transition update the worktree's harness or run
gate/finish from the updated main checkout, and never start an old unqueued
gate beside a queued finish. Force-killing a gate/finish can leave orphaned
`npm`/Playwright children after the lock is released; kill those manually
(residual risk). `npm run gate:release`/`npm run release` keep their separate
full-suite validation and `flow-release-gate` stamp and are not queued
(follow-up); `session:start` cleanup, `feature:start` and `clean-worktrees` do
not check this queue or stamp (follow-up if a direct race is later shown).
After rollout, record the first 10 queued gate/finish runs' queued count, wait
p50/max, holder duration, gate first-pass rate, contention failures, stale
reclamations and owner interventions; retire the log once the queue is steady.

`node harness/bin/session-start.js` also removes finished worktrees of earlier
sessions (never its own; `--no-clean` reports only) and clears the main
checkout's `tmp/` scratch except `tmp/waves/` (logs of `done` waves are pruned)
and the wave-chain lock. `node harness/bin/clean-worktrees.js`
reports them; `--apply` removes them. `node harness/bin/agent-cost.js` prints the
current branch's cost so far. Session state: `harness/state/STATE.md` (curated
Now/Next, edited on `develop` only), per-session `harness/state/handoffs/`
fragments written on the branch, and the branch notes. The whole harness is
mapped in `harness/README.md`.

### Refactor wave chain

Architecture refactor waves and multi-phase spec phases run as a serial chain declared in `harness/config/waves.json` (ADR 0019). An entry with a `tasks` list is a spec phase restricted to those task ids; entries without `tasks` are refactor waves. The manifest names each entry's plan; the wrapper runs it in a fresh worktree and fresh top-level OpenCode session (`.opencode/agents/flow-wave.md`), so no session inherits an earlier entry's transcript.

```bash
npm run wave:next              # start the next pending wave (add -- --dry-run to preview)
npm run wave:finish -- wave-0  # run from the wave worktree after committing and gating
```

- `npm run wave:next` holds the shared lifecycle queue (ADR 0038) only for its manifest/start/push critical section, not while the detached agent runs; it requires the main checkout on `develop`, marks the next wave `running` in the manifest (committed), creates its worktree through `start-feature`, and launches `opencode run` detached with the wave plan attached. Output goes to `tmp/waves/<id>.log`. `--only <wave-id>` refuses to start anything other than the next wave; `--max-waves <n>` stops once `n` waves are `done`; `--dry-run` prints the command without touching state.
- The wave agent implements only its plan, commits, runs `npm run gate` until green, then runs `npm run wave:finish -- <wave-id>` once. A spec-phase agent implements and checks off only its listed task ids, appends its review as a `## <phase id>` section of the owning spec's `review.md` (starting with the `lint:review` metadata block), advances `spec.md` status only when no unchecked task remains, and may dispatch one bounded `flow-reviewer` agent when a mandatory trigger applies. A final phase whose tasks include `develop`-side runs completes them from the main checkout after `wave:finish`, committing directly on `develop`; it must be the last queued entry so auto-next starts nothing while the tail runs. A phase boundary never ends the work while later-phase tasks remain unchecked.
- `npm run wave:finish -- <wave-id>` holds the same lifecycle queue across `harness/bin/finish-feature.js` (gate check, merge into `develop`, cost row and branch-note removal on `develop`, tests there when the base moved, worktree cleanup), the manifest commit and the push. It passes its random ownership token to the child finish; the child honours it only when it matches the owner record (same branch/base), and the child passes that same token to its internal gate so finish→gate reuses the hold without a nested ticket; a wrong or missing token never bypasses the queue. Exit 0 marks the wave `done` and auto-starts the next pending wave unless `--no-next` or `--max-waves` stops it; exit non-zero marks it `failed`, keeps the worktree, and stops without retrying. Fix the worktree and rerun `wave:finish` to resume. `wave:finish` reads the wave id from its argument, `FLOW_WAVE_ID`, or the checked-out wave branch.
- Never edit `harness/config/waves.json` statuses by hand during a run and never bypass `finish-feature`; the wrappers commit manifest changes on `develop` so its clean-base check holds.

Agent guidance (`AGENTS.md`, `harness/docs/*.md`, the Flow skills under
`.agents/skills/` and the dogfood product-skill copies under `.opencode/skills/`)
is tracked in git, so a worktree gets it automatically. The upstream GitHub Spec
Kit integration under `.specify/` is tracked too; its generated `.agents/skills/speckit-*`
skills are CLI-managed (`uvx --from specify-cli==1.5.1 specify`).

## Review

Risky changes get an independent review before the gate. The triggers are in
`.agents/skills/flow-review/SKILL.md`: `src/shared/`, `harness/`,
`.opencode/agents/` and the listed security/trust boundaries. Run
`npm run check:review-model` first; it reads the pinned models from the
reviewer agent frontmatter and checks `opencode models`. Dispatch the
`flow-reviewer` agent (`.opencode/agents/flow-reviewer.md`, pinned to
`openrouter/~z-ai/glm-flash-latest`). It is read-only except for writing
`review.md` in the owning spec folder, and a failed dispatch is a blocker to
report, never a reason to skip the review.

The reviewer writes a metadata block in `review.md` (append a new section for
later phases; never rewrite earlier sections):

```markdown
- **Base**: <merge-base sha>
- **Head**: <reviewed commit sha>
- **Reviewer**: <session id or "flow-reviewer">
- **Model**: openrouter/~z-ai/glm-flash-latest
- **Verdict**: pass | needs-changes
```

`npm run lint:review` is a gate level (not part of `lint:all`, so pre-commit
does not block the first commit before review). When changed files touch a
mandatory trigger path, it requires a `review.md` block whose `Base` matches
the merge-base, whose `Head` is an ancestor of HEAD, and after which only
`specs/` or `harness/state/` changed. Code changed after `Head` invalidates
the review; re-review and record the new `Head`. `Verdict: needs-changes`
needs an `Owner disposition` line; otherwise fix and re-review until `pass`.

Spec review is advisory but required: after filling `spec.md`, `plan.md`,
`tasks.md` and `checklist.md` for a spec-kit spec and before implementation,
dispatch the `flow-spec-reviewer` agent (`.opencode/agents/flow-spec-reviewer.md`).
It writes `spec-review.md` in the owning spec folder with `Spec`, `Verdict`,
`Reviewer`, `Model` and findings. Its verdict is not gate-blocking; a
spec-kit spec without `spec-review.md` shows as a non-failing `lint:specs`
advisory notice and the new-spec checklist includes the step.

## Commit convention

```
type(scope): subject
```

- **type** (as used in the log): `feat`, `fix`, `refactor`, `docs`, `chore`,
  `test`, `ci`, `style`, `perf`, `release`; spec-driven work also uses `spec`
  (new spec document) and `plan` (architecture plan).
- **scope** is optional: a spec number (`feat(105): …`) or the area touched
  (`fix(bpmn): …`, `docs(releases): …`). Area scopes are the common case.
- Subject is a short imperative description of what the change does.
- Merge commits are the default `git merge` message.

## Spec lifecycle

### Assess-first spec writing

Spec documents and their artifacts are **tracked** in `specs/<NNN>-<name>/`.
Pre-spec assessment artifacts from the upstream GitHub Spec Kit `assess`
extension live under `.specify/assessments/<slug>/` and feed the spec; they are
not a second feature home. `tmp/` is gitignored scratch for build/test logs,
caches, throwaway prototypes and worktrees only: never put specs, mockups,
research notes, evaluation reports or sample artifacts there. Durable decisions
still land in ADRs.

Every `spec.md` declares `**Workflow**: spec-kit` (feature/behaviour work with
FR/AC/tasks), `mockup-frames` (frame-based mockup work with
`## Frame requirements`) or `record` (evaluation/research records);
`lint:specs` requires one of those markers.

| Artifact                      | Path inside the spec folder   | Purpose                                                                                                                                                                                                                      |
| ----------------------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Specification                 | `spec.md`                     | Understanding (owner paraphrase, goal, scope, assumptions/exclusions), approaches considered, problem, user scenarios, numbered `FR-###` requirements, clarifications, `AC-###` acceptance criteria, testing layer and files |
| Implementation plan           | `plan.md`                     | Approach, architecture/contracts, files and layers, test layer, risks and out of scope                                                                                                                                       |
| Task list                     | `tasks.md`                    | `- [ ] T001 ... (FR-###, AC-###)` tasks covering every requirement; checked before `Implemented`                                                                                                                             |
| Quality checklist             | `checklist.md`                | Spec-kit checklist the owner/agent completes before marking the spec done                                                                                                                                                    |
| Mockup / sample artifacts     | `mockup.html`, media, samples | Approved mockup HTML and sample artifacts; `npm run mockup:new` copies the HTML here                                                                                                                                         |
| Research / evaluation records | notes, `evaluation.md`        | Spike notes, agent evaluations, findings and follow-ups (for example `specs/186-cli-evaluation/`)                                                                                                                            |

Lifecycle:

1. **Assess, when non-trivial.** For a non-trivial or ambiguous feature, run the `flow-assess` skill (`.agents/skills/flow-assess/SKILL.md`) first: it runs the upstream GitHub Spec Kit `assess` stages (`intake → research → define → shape → decide`, generated skills under `.agents/skills/speckit-assess-*/SKILL.md`) and may use bounded DeepSeek subagents to prototype competing concepts in throwaway `tmp/assess/<slug>/<option>/` scratch. A `go` verdict hands its decision summary to step 2; `needs-clarification` and `kill` stop before a spec is written. Assessment artifacts live only under `.specify/assessments/<slug>/`.
2. **Specify.** Run `npm run spec:new -- <name>` (or `npm run mockup:new -- <name> --html <path>` for a mockup frame/menu request). Fill `spec.md`: replace the `## Understanding` prompt with the owner's confirmed paraphrase plus goal, scope and assumptions/exclusions; record alternatives and the chosen approach under `## Approaches considered` (note why no alternative was needed for trivial work); number requirements `FR-###`, record clarifications/open questions, write testable `AC-###` criteria and link each to `FR-###`. Specs created after 2026-12-29 also fill `**Surfaces**:`, `**Default state**:`, `**Visual evidence**:` and `Distinct from X by Y` (or `**Surfaces**: none (internal, why)` for an internal change, and `**Visual evidence**: none (no UI, why)` for a non-UI user-facing change) and include a Journey AC. Docs-, comment- and typo-only changes and behaviour-preserving refactors skip this.
3. **Plan.** Fill `plan.md` with the smallest complete approach, the test layer from [TESTING.md](TESTING.md) § Which layer verifies your change?, files/areas and risks.
4. **Tasks.** Fill `tasks.md` with `T###` tasks referencing every `FR-###` (and `AC-###`). Keep tasks unchecked while working; set `**Status**: In progress` once implementation starts.
5. **Implement and verify.** Check tasks only as their check passes. Mark a row `complete` only through `npm run acceptance:verify -- <file>` for mockup work. `**Status**: Implemented (YYYY-MM-DD)` requires all tasks checked and the linked checks/gate green; an `Implemented` line never lists uncommitted work or open items — put those on an `**Open items**:` line or in a follow-up spec. Use `In validation`, `Superseded` or `Draft` as appropriate.
6. **Keep it tracked.** `lint:specs` requires a `**Workflow**` marker, rejects `tmp/` paths in tracked specs, mockup paths outside `specs/` or missing, missing `plan.md`/`tasks.md`/`checklist.md`, a missing, empty or placeholder `## Understanding` on spec-kit specs (a shrink-only baseline at `harness/checks/baselines/spec-understanding-baseline.json` exempts legacy spec paths from this rule only; new specs are never exempt, and an entry whose Understanding becomes concrete fails as stale until removed), untraceable `FR-###`/`AC-###`/task mappings for spec-kit, unchecked tasks on `Implemented`, the dated validation-loop rules below, and `harness/state/escaped-defects.json` classifications and linked paths when that log exists. `lint:docs` resolves inline paths, sections, links and inline `npm run`/`node` script names across guidance, ADRs, specs and acceptance checklists. `lint:acceptance` rejects mockup metadata outside `specs/` or missing.

### Validation feedback loop

Spec-vs-fixture checks are not enough; the validation loop closes on the user's
entry surface, default/clean and first-run empty state, real-scale data, and
confusable neighbouring UI.

- **Date mechanism.** A spec's creation date is its `**Created**: YYYY-MM-DD`
  metadata line (required and emitted by `spec:new`; no git-history lookup, so
  integration cannot move it). Specs created on or before 2026-12-29 are
  grandfathered; specs created after 2026-12-29 must declare `**Surfaces**:`
  (or `Surfaces: none (internal, why)`), at least one Journey AC (`AC-###
  (Journey, FR-###)`), `**Default state**:`, a `**Visual evidence**:` line
  naming an existing tracked image under `specs/` (or `none (no UI, why)` for
  a non-UI surface), and a `Distinct from X by Y` line. Default-off flags also
  need `**Owner decision**:` and `**Hand-test**:` instructions naming the
  `flow.*` flag.
- **Test contracts.** Feature behaviour is proved through the real
  dispatcher/surface; catalogue contracts enumerate from the live registry at
  runtime and are exercised on confirm and cancel; a hand-maintained allowlist
  of contract-breakers is banned. See `harness/docs/TESTING.md § Validation
  feedback loop`.
- **Escaped-defect log.** Hand-test escapes are recorded in
  `harness/state/escaped-defects.json` with classification `spec-gap`,
  `seam-untested`, `fixture-scale`, `default-state` or `visual-judgement`, the
  fixing spec/lane and the regression test path (or an honest test-pending
  reason when the fixing lane is not in this tree). `lint:specs` checks the
  linked paths exist.
- **Finish report.** Lead with journey evidence, screenshot viewed, shipped
  default state and residuals first; "gate green" alone is never done. See
  `harness/docs/ACCEPTANCE.md § Finish report`.

Historic specs whose mockup was lost before tracking use `Mockup: (not retained)` (or `(manual)` when no mockup exists). Never point a tracked spec or checklist at `tmp/`.

## Architecture Decision Records

Every ADR — app and agent harness (agent docs, guardrail lints, session state,
the feature lifecycle) — lives in `docs/adr/` with one number sequence, one index
and one generated catalog (ADR 0019, amended by ADR 0029).
Read `docs/adr/README.md` or `docs/adr/adr-catalog.tsv` before making structural
changes - the _why_ behind the rules is there.

Write a new ADR, in the same commit as the code, when:

- A new external dependency is added
- A storage strategy changes
- A new cross-cutting pattern is introduced
- A core abstraction is added or replaced
- A decision was made between two meaningfully different approaches

Not for bug fixes, styling or refactors. **An active ADR's decision doesn't
change in place.** Reversing it takes a new ADR that supersedes it; narrowing or
extending it takes a new ADR with `amends`, plus `amendedBy` on the old one.
Fixing a stale path or symbol in an active ADR is allowed. Use the front matter
template in [README.md](../../docs/adr/README.md). Scaffold the file with
`npm run adr:new -- <name>`: it picks the next free number, writes valid front
matter and refreshes the index and TSV catalog in one step; never edit the
index by hand. Check other worktrees for numbers already taken.

## Packaging

| Command                 | Tests | Use when                 |
| ----------------------- | ----- | ------------------------ |
| `npm run package`       | none  | Quick local testing      |
| `npm run package:smoke` | smoke | Pre-release sanity check |
| `npm run package:full`  | all   | Final release validation |

The VSIX lands in `releases/`. Install it with
`code --install-extension releases/<name>.vsix`, or Extensions → ⋯ → Install
from VSIX.

### RC hand-test checklist

Run this against the exact RC VSIX before any publish decision, and record
the evidence (template below). A surface nobody opens is not hand-tested:
the 2026-12-29 RC smoke never exercised the spec 246 Left Panel because it
sat behind the off-by-default `flow.home.enabled` flag and the hand-test
pack omitted the flip. The flag has since been dropped (panel always
available, setting deprecated and ignored), so the checklist now proves
visibility by default instead of documenting a flip. Any future
off-by-default flag an RC covers must be named here with its exact enable
steps.

**Left Panel (Flow Home, spec 246) — visible by default, no flag.** There
is nothing to turn on: no `when` gate on the view or its palette commands,
no Beta labelling, and `flow.home.enabled` is deprecated and ignored, so a
legacy `false` in any `settings.json` must not hide the panel.

1. Install the RC VSIX and open a workspace folder with a few Markdown notes.
2. Click the Flow icon in the Activity Bar — it must be there without
   touching any setting. If it is missing, that is a defect (or a stale
   VSIX): record the installed version before changing anything.
3. **Build check — one column, not four tabs.** The current build shows one
   scrolling column with no tabs, in this order (empty sections hidden):
   header, Share, Needs attention, Get started (first run only), Continue,
   This note, Create, and Workspace health (collapsed). If you see
   Note / Workspace / Skills / Setup tabs, that is a stale build or an old
   VSIX: stop, record the installed version, and reinstall the rebuilt RC —
   do not hand-test the old panel and report it as the new one.
4. With a note open, confirm This note and Continue populate, Create offers
   New note and From template, Workspace health expands, the Skills Library
   opens from the header overflow menu, and **Flow: Show get started** /
   **Flow: Refresh home** appear in the Command Palette. Note the badge:
   only a share decision/conflict, offline share failure or index error
   badges.
5. Legacy-setting check: add `"flow.home.enabled": false` to the User
   `settings.json`, reload the window, and confirm the panel and palette
   commands are still there (VS Code marks the setting deprecated). Remove
   the line afterwards and record that you did.

**Clean-profile smoke, panel visible by default.** Run this on the rebuilt
RC, in a throwaway profile, so default visibility is proven on the shipped
artifact rather than a daily profile with inherited settings:

1. Pick two fresh temporary directories, one for user data and one for
   extensions, plus a small sample workspace (for example notes named
   Website Redesign and Launch Checklist). Never reuse the daily profile.
2. Install the RC into that profile, using the same two directories for the
   install and the launch:

   ```bash
   code --user-data-dir <tmp>/flow-rc-user --extensions-dir <tmp>/flow-rc-ext --install-extension releases/<name>.vsix
   code --user-data-dir <tmp>/flow-rc-user --extensions-dir <tmp>/flow-rc-ext <sample-workspace>
   ```

3. Before touching any setting, confirm the default: the Flow icon is in
   the Activity Bar, the panel opens, and the Flow Home commands are in the
   Command Palette.
4. Run the one-column build check (step 3) plus the open-note checks
   (step 4) and the legacy-setting check (step 5). Open a note in the Flow
   editor and save an edit, so the smoke covers activation, the panel and
   the editor together.
5. Capture evidence before deleting the throwaway profile: a screenshot of
   the one-column panel and the filled record below. File it with the
   owning spec's evidence (for spec 246:
   `specs/246-left-panel-one-panel/evidence/rc-hand-test.md`).

**Evidence record** (one per RC; "not run" is a result, silence is not):

| Field | Value |
| ----- | ----- |
| Date / tester / machine | |
| VSIX file, version and SHA-256 | |
| Git SHA the VSIX was built from | |
| VS Code version and OS | |
| Profile | clean (`--user-data-dir` + `--extensions-dir`) or daily |
| Panel visible by default, no setting touched | pass / fail |
| One-column build check (no Note/Workspace/Skills/Setup tabs) | pass / fail |
| Open-note checks (This note, Continue, Create, health, Skills Library, palette) | pass / fail |
| Legacy `flow.home.enabled: false` ignored after reload | pass / fail |
| Screenshot evidence filed at | |
| Defects / residuals | |

## Releasing

Releases are cut directly from `develop` and published to:
- the **VS Code Marketplace** (extension `kamransethi.gpt-ai-markdown-editor`, display name **Flow Markdown Editor**, publisher `kamransethi`),
- **Open VSX** (`kamransethi/gpt-ai-markdown-editor`),
- a **GitHub Release** on this repo with the primary `.vsix` attached, and
- the **GitHub Pages docs site**, whose Releases page links to that `.vsix`.

The legacy listing `legacy-publisher.gpt-ai-markdown-editor` can be included in the
same release by passing its product ID; the same code/version is packaged for
each selected product ID and published automatically to both registries.

### Quick path

Ask the agent to release (it loads the `flow-release` skill,
`.agents/skills/flow-release/SKILL.md`):

```
npm run release -- --dry-run
```

The skill reconciles commits since the last tag (including changes that skipped
the Flow development process) into `CHANGELOG.md` `[Unreleased]`, reviews docs
delta, shows the computed version, notes, product IDs and publish targets, and
waits for your confirmation before running `npm run release`.

- Release only the new product (default package identity):
  `npm run release`
- Release both new and legacy identities in one cut:
  `npm run release -- --product-id kamransethi.gpt-ai-markdown-editor --product-id legacy-publisher.gpt-ai-markdown-editor`
- `--product-id <publisher>.<name>` is repeatable and replaces the selected
  set: exactly those IDs are built and auto-published, and the set must include
  the `package.json` identity (the primary product attached to the GitHub
  Release and shipped as `latest.vsix`). Omitting it selects only the
  `package.json` identity. Any supplied ID whose publisher/name differs from
  `package.json` is packaged by temporarily swapping those fields (restored
  before the release commit); all identities share the same commit, tag,
  version and built `dist/` bundles.

### Prerequisites per publisher/namespace

- Create the Marketplace publisher (`kamransethi`) and Open VSX namespace
  (`ovsx create-namespace kamransethi`) and tokens allowed to publish there.
- Store tokens in `CREDENTIALS.env` (never committed, never logged). Lookup
  prefers per-publisher keys and falls back to unsuffixed keys:
  - `VSCODE_MARKETPLACE_PAT_<PUBLISHER>` (e.g. `..._KAMRANSETHI`),
    fallback `VSCODE_MARKETPLACE_PAT`.
  - `OPEN_VSX_PAT_<PUBLISHER>`, fallback `OPEN_VSX_PAT`.
- Install and authenticate the GitHub CLI (`gh auth login`); `gh` creates the
  GitHub Release and the docs workflow uses the repo token.
- The repo/Pages URLs in this tree point at `kamransethi/Flow`; move/create
  the GitHub repository and Pages there before publishing links.

### Versioning

Versions are **calendar-based**: `YYYY.M.DNN` from the **local** date the
release is cut, `NN` a two-digit same-day build counter (e.g. `2026.9.1601` =
first build on 16 September 2026; no zero-padding on month or day). Still valid
3-part semver, so `vsce`/VS Code accept it and `updateChecker.ts`'s `isNewer`
needs no changes. A second release the same day takes the next counter; the
next day is used only once the same-day candidates are taken. Legacy
`YYYY.M.D` still parses (`scripts/lib/dateVersion.mjs`). No
patch/minor/major distinction.

### What `npm run release` does

`scripts/release.mjs`:

- Requires a clean `develop` in sync with `origin/develop`, after fetching
  tags; refuses an existing `v<version>` tag, an empty `## [Unreleased]`,
  missing/inconsistent dependencies (`npm ls --depth=0`, local `vsce`/`ovsx`),
  invalid/missing registry tokens for any selected product ID, a dead git push
  credential (`git push --dry-run --no-verify`), an icon over 1024x1024
  (`scripts/lib/releaseChecks.js`), missing relative README images, or a
  display name already used by another listing on the VS Code Marketplace or
  Open VSX. It also requires authenticated `gh`, a passing `npm run docs:build`
  and GitHub Pages configured to serve the `gh-pages` branch.
- Verifies each publisher's Marketplace and Open VSX token
  (`vsce verify-pat`, `ovsx verify-pat`) before the long gate; tokens are
  loaded by the script from `CREDENTIALS.env` (or env overrides) and passed
  only via child env (`VSCE_PAT`, `OVSX_PAT`), never logged or on a command line.
- Runs `npm run gate:release` (lint, build, Jest, full Playwright, full E2E) —
  aborts on failure; skips it when the stamped commit differs only by
  version/changelog files.
- Computes the next date version, bumps `package.json` + `package-lock.json`,
  cuts `## [Unreleased]` into a dated section and re-adds an empty one.
- Builds the release bundles once (`npm run build:release`), then packages one
  `.vsix` per selected product ID into `releases/v<version>/` (primary
  `<name>-<version>.vsix`, extras `<publisher>.<name>-<version>.vsix`).
  README links/images are rewritten to the repository's `develop` branch by
  `VSCE_PACKAGE_FLAGS` in `scripts/lib/packaging.js`.
- Commits, tags `v<version>`, pushes `develop` and the tag.
- Publishes each VSIX to the VS Code Marketplace and Open VSX with
  `--packagePath --skip-duplicate`, then verifies each registry reports the
  version (Open VSX can remain inactive in moderation for a few minutes).
- Runs `gh release create` with the primary VSIX and changelog notes; the
  published release triggers the docs site deploy.
- Ends with a `Release retrospective` block (what went wrong, how we can
  improve, follow-ups, suggested harness feedback row). The
  `flow-release` skill writes that row under `harness/state/feedback/` and
  reports it to the owner, like the rest of the harness.
- On a partial failure prints exact retry commands without token values; a
  failed build before commit/tag restores the bumped files.
- `--dry-run` prints the version, selected identities, VSIX paths, commits
  since the last release tag and the notes without fetching, building or
  calling `gh`/registries/PAT verification, and without requiring credentials;
  it writes/publishes nothing. It reads local tags only, so run
  `git fetch --tags` first (or note the real release re-fetches and recomputes
  before proceeding) when remote tags may be newer. `--gate-only` runs and
  stamps just the release gate.

Publishing the GitHub Release triggers `.github/workflows/release-docs.yml`
(`release: published`), which downloads the published `.vsix`, copies it to
`downloads/latest.vsix`, builds the VitePress site and force-pushes `gh-pages`.
Triggering on the release (not the tag push) guarantees the asset exists
before the download.

### Docs site

| Command               | What it does                                                |
| --------------------- | ----------------------------------------------------------- |
| `npm run docs:dev`    | Preview locally with hot reload                             |
| `npm run docs:build`  | Build into `docs/site/.vitepress/dist/`                     |
| `npm run docs:deploy` | Rebuild + redeploy `gh-pages` **without** cutting a release |

To refresh the site and its screenshots after features
ship, follow the `flow-docs` skill (`.agents/skills/flow-docs/SKILL.md`): it
plans, asks for approval, then updates the pages and screenshots.

`docs/site/public/install.sh` and `install.ps1` always fetch
`downloads/latest.vsix`, so they never reference a version number and **never**
**need changing when a new version ships**.

### Listing and search optimization (SEO)

Run this short checklist before cutting a release:

- **Marketplace listing** (`package.nls.json` `description`, `package.json` `keywords` and `categories`): lead with the search terms users type ("Markdown editor", "VS Code", "WYSIWYG", "Mermaid", "diagrams", "PDF", "Word"); keep the description one factual sentence naming the top features; add any new feature keyword.
- **README**: keyword-rich H1 and opening paragraph, one H2 per major capability, current screenshots with descriptive alt text, and a FAQ covering common searches (free/open source, save fidelity, AI privacy, export, supported formats).
- **Docs site** (`docs/site/.vitepress/config.mts` `title`, `description`, `head` and `transformHead`): site title, description, keywords, Open Graph/Twitter cards, canonical URL and per-page `description` frontmatter on key landing pages.
- **Docs delta**: confirm the docs site builds (`npm run docs:build`) and new feature pages carry a `description` frontmatter line.

### Safety nets

- `scripts/release.mjs` prints exact recovery/retry commands if it fails
  partway (tag pushed, a registry failed, or `gh release create` failed). Read
  them rather than guessing; tokens are referenced by their CREDENTIALS.env key
  name, never printed.
- Releases are cut from `develop` (no separate release branch), which the
  lifecycle keeps pushed; there is no PR step. Never force-push or push `main`.

Before telling the user a task is done, run `AGENTS.md § Gate — before you say
it's done`.
