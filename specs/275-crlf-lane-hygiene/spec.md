# Feature Specification: crlf-lane-hygiene

**Spec**: `275-crlf-lane-hygiene`
**Mockup**: `(manual)`
**Created**: 2026-12-31
**Status**: Implemented (2026-12-31)
**Workflow**: spec-kit
**Surfaces**: none (internal harness, scripts and developer-tooling policy; no product UI)
**Default state**: Repository, harness scripts and test git helpers are LF-only on every OS; lanes must exit without blocking questions or background jobs.
**Visual evidence**: none (no UI, tooling-only change)
**Distinct from**: `specs/274-remove-upstream-attribution` by fixing root LF enforcement and unattended-lane exit rules instead of public copy.

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: Remove the two recurring Windows factory frictions at their root: CRLF leakage from Git/editor defaults and lanes hanging after their final report.
- **Scope**: Root `.editorconfig`, `.gitattributes`, Jest config system-config isolation, shared harness/scripts git invocations, real-git test git environment helper, and unattended-lane rules in `AGENTS.md` and `.opencode/agents/flow-wave.md`.
- **Assumptions / exclusions**: No per-file line-ending rewrites; temp test repositories stay LF without requiring `GIT_CONFIG_NOSYSTEM=1` from the parent shell. No product code, release publishing, or opencode app changes.
- **Confirmed paraphrase**: Root-cause Windows CRLF issues in the repo/scripts and lane hangs after the final report, fix both at the root with evidence and regression checks, without disturbing the active release lane.

## Approaches considered

- **Option 1**: `.editorconfig` + `.gitattributes` LF rules, pin `core.autocrlf=false` in shared git helpers/scripts, pass an explicit clean env from the real-git tests, and add the no-question/no-background-job lane rules with tests. Chosen: root fixes only, no per-file conversion.
- **Option 2**: Normalize individual files or require every gate invocation to set `GIT_CONFIG_NOSYSTEM=1`. Rejected: per-file and still environment-dependent.
- **Option 3**: Patch OpenCode's job runner. Rejected: outside the Flow repository and would disturb the running service.

## Problem

Windows system Git config (`core.autocrlf=true`) leaks into temp test repositories and scripts, while Jest's jsdom environment copies `process.env` so `beforeAll` edits never reach `execFileSync` children; gate runs therefore needed a parent `GIT_CONFIG_NOSYSTEM=1`. Lanes also hung after their final report when an agent blocked on the `question` tool or left a background/auto-backgrounded shell job running (including an orphaned SSH loop that stayed alive for hours).

## User scenarios

- As a Windows developer, I run `npm run gate` on a clean checkout without setting `GIT_CONFIG_NOSYSTEM=1` and real-git suites pass with LF-only temp repositories.
- As a repo maintainer, editors and throwaway Git repos created by scripts never introduce CRLF.
- As a lane operator, an unattended lane stops with a clear blocker in its final message instead of waiting on a question or leaving a background process running.

## Requirements

- **FR-001**: The repository declares LF text endings at the root in `.editorconfig` and keeps `.gitattributes` LF rules for scripts and all text.
- **FR-002**: Shared git helpers, Jest config and release/deploy/fetch scripts pin/isolate `core.autocrlf=false` so Windows system Git config cannot introduce CRLF.
- **FR-003**: Real-git tests pass their clean Git environment explicitly to every git child, independent of the parent shell environment; `jest.config.js` ignores system Git config for test children.
- **FR-004**: Unattended lanes and the flow-wave agent never call the `question` tool, never leave background jobs/child processes running, bound long/network/SSH commands with timeouts, and exit promptly after the final report.

## Clarifications

- None.

## Acceptance criteria

- **AC-001** (Journey, FR-001): Root `.editorconfig` has `root = true` and `end_of_line = lf`, `.gitattributes` has the `* text=auto eol=lf` rule plus script LF rules, and the harness LF policy test passes.
- **AC-002** (FR-002): The harness `git` helper checks out LF in a temp repo configured with `core.autocrlf=true`; scripts pass `-c core.autocrlf=false` / LF env to git children.
- **AC-003** (FR-003): All four `src/__tests__/features/gitSync/*.realgit.test.ts` suites pass with no `GIT_CONFIG_NOSYSTEM` in the parent environment.
- **AC-004** (FR-004): `laneHygiene.test.ts` guards the lane rules in `AGENTS.md` and `.opencode/agents/flow-wave.md`, and `npm run gate` is green.

## Out of scope

- Per-file CRLF normalization, product feature code, publishing/releasing, and changing the OpenCode app or its database.

## Testing

- Layer: harness Jest for root policy and lane-rule guards; existing real-git suites for the Windows environment regression; full gate for integration.
- Proof: `npm test -- harness/tests/lineEndings.test.ts harness/tests/laneHygiene.test.ts`; `npx jest src/__tests__/features/gitSync/gitSyncService.realgit.test.ts src/__tests__/features/gitSync/gitShareService.realgit.test.ts src/__tests__/features/gitSync/gitRestoreService.realgit.test.ts src/__tests__/features/gitSync/gitRecovery.realgit.test.ts --runInBand` without `GIT_CONFIG_NOSYSTEM`; `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `.editorconfig` | Root LF/UTF-8 editor policy |
| `.gitattributes` | Explicit LF rule for text and shell/PowerShell scripts |
| `jest.config.js` | Ignore Windows system git config in test children |
| `src/__tests__/helpers/gitEnv.ts` | Shared clean Git env for real-git tests |
| `src/__tests__/features/gitSync/` real-git suites | Pass clean Git env to git children |
| `harness/lib/worktreeCleanup.js`, `harness/lib/gitPush.js` | Pin `core.autocrlf=false` in harness git helpers |
| `scripts/release.mjs`, `scripts/deploy-docs.mjs`, `scripts/fetch-ofk-canvas-src.js` | Pin LF Git env for release/deploy/fetch children |
| `AGENTS.md`, `.opencode/agents/flow-wave.md` | Lane exit hygiene rules |
| `harness/tests/lineEndings.test.ts`, `harness/tests/laneHygiene.test.ts` | Regression guards |
| `specs/275-crlf-lane-hygiene/**` | Spec artifacts and evidence |
