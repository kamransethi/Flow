# Implementation Plan: three-machine-sync

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-29

## Approach

Smallest complete enforcement: repo rule in `AGENTS.md`, a pure sync-warning builder in `harness/lib/sessionState.js`, and read-only git plumbing in `harness/bin/session-start.js` (best-effort fetch with timeout, `rev-list --left-right --count`, porcelain count). Mode-only hook fix via `git update-index --chmod=+x`. One-line E2E candidate addition. Copy the unique branch note byte-identical.

## Architecture and contracts

- Harness session-start contract gains an optional `sync` input; absent/null renders nothing, so existing callers and tests are unchanged.
- No extension runtime, storage or dependency change.

## Files and layers

- `AGENTS.md`, spec folder, `CHANGELOG.md`: documentation tier lints.
- `harness/lib/sessionState.js`, `harness/bin/session-start.js`, `harness/tests/sessionStart.test.ts`: harness Jest.
- `src/__tests__/e2e/helpers/launch.ts`: build/typecheck in full gate.
- `harness/githooks/*`: git index mode check.

## Risks and out of scope

- Fetch at session start adds up to the timeout when offline; bounded at 15s and failure is silent.
- No mechanical finish lock and no auto-pull: deliberate, stated in `AGENTS.md`.
