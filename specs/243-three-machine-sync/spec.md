# Feature Specification: three-machine-sync

**Spec**: `243-three-machine-sync`
**Mockup**: `(manual)`
**Created**: 2026-12-29
**Status**: Implemented (2026-12-29)
**Workflow**: spec-kit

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

- **Goal**: Make the SHITBOX + APPSERV + MacBook Pro pipeline sync by repo rule and mechanical check, not by coordinator memory, so stale clones stop accumulating.
- **Scope**: `AGENTS.md` three-machine sync section; read-only `session:start` sync warning; git hooks stored executable; Linux E2E VS Code discovery at `/opt/vscode/code`; preserve the unique MacBook spec-221 branch note in-repo.
- **Assumptions / exclusions**: GitHub `origin/develop` is the only source of truth. No mechanical cross-machine finish lock yet; Pepper holds the finish token. No publish or release.
- **Confirmed paraphrase**: Kamran, 2026-12-28: each OpenCode instance codes, then merges back and syncs from the public GitHub repo; audit all three machines and enforce the protocol.

## Approaches considered

- **Option 1**: Chat-only coordination. Rejected: it is what allowed stale clones; a new session inherits nothing.
- **Option 2**: Repo rule in `AGENTS.md` plus a read-only `session:start` fetch/ahead-behind/dirty warning. Chosen: every OpenCode instance inherits it, and the check is small, offline-safe and never mutates the tree.
- **Chosen**: Option 2. A mechanical finish lock is a follow-up; the token rule is stated in `AGENTS.md` meanwhile.

## Problem

The finish/gate queue is per-clone, so nothing serialises finishes across machines, and nothing warns a session that its clone is behind `origin/develop`, ahead with unpushed commits, or dirty. Unix clones also dirty themselves after `npm ci` because git hooks are stored non-executable, and Linux E2E cannot find VS Code installed at `/opt/vscode/code`.

## User scenarios

- As an agent starting a session on any machine, I see a sync warning when my clone is behind, ahead or dirty, so I pull, push or stop instead of coding on stale `develop`.
- As the owner, I read one sync rule in `AGENTS.md` that every machine's agent inherits, including serial finishing and SHA reporting.

## Requirements

- **FR-001**: `AGENTS.md` states the three-machine sync protocol: canonical clones, start clean or stop, branch from origin with one owner, push early (relay when a machine has no GitHub credential), serial finishing via the finish token, finish against fresh origin, sync after landing, SHA reporting, no force-push, publish stays owner-approved.
- **FR-002**: `session:start` best-effort fetches `origin/develop` and prints a sync warning with ahead/behind/dirty counts; it never pulls, never fails the session, and stays silent when current/clean or when sync state is unknown.
- **FR-003**: `harness/githooks/pre-commit` and `pre-push` are stored executable (100755) so `npm ci` prepare stops dirtying Unix clones.
- **FR-004**: Linux E2E VS Code discovery includes `/opt/vscode/code`.
- **FR-005**: The unique MacBook spec-221 branch note exists in-repo at `harness/state/branches/spec-221-graph-2d-return.md`, byte-identical to the MacBook original.

## Clarifications

- None.

## Acceptance criteria

- **AC-001** (FR-001): `AGENTS.md` contains the three-machine sync section; doc lints pass.
- **AC-002** (FR-002): Harness test proves the warning text for ahead/behind/dirty and silence when current or unknown; `session:start` runs clean on a current clone.
- **AC-003** (FR-003): `git ls-files -s harness/githooks/` shows 100755 for both hooks.
- **AC-004** (FR-004): `launch.ts` Linux candidates include `/opt/vscode/code`; typecheck/build passes in the gate.
- **AC-005** (FR-005): SHA-256 of the in-repo branch note matches the MacBook original (`5af0af0d…`, 954 bytes).

## Out of scope

- Mechanical cross-machine finish lock, deploy keys, extension publish/release, deleting stale clones (coordinator sweep after landing).

## Testing

- Layer: `harness/docs/TESTING.md § Which layer verifies your change?` — harness Jest for the session-start warning, doc lints for `AGENTS.md`/spec, full gate because `harness/` and E2E helper code change.
- Proof: `npm test -- harness/tests/sessionStart.test.ts` (AC-002); `git ls-files -s harness/githooks/` (AC-003); `shasum -a 256 harness/state/branches/spec-221-graph-2d-return.md` (AC-005).
- `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `AGENTS.md` | Three-machine sync protocol section |
| `harness/lib/sessionState.js` | Sync warning lines in session context |
| `harness/bin/session-start.js` | Best-effort fetch + ahead/behind/dirty counts |
| `harness/tests/sessionStart.test.ts` | Sync warning test |
| `harness/githooks/pre-commit`, `harness/githooks/pre-push` | Stored executable |
| `src/__tests__/e2e/helpers/launch.ts` | `/opt/vscode/code` Linux candidate |
| `harness/state/branches/spec-221-graph-2d-return.md` | Preserved MacBook branch note |
| `CHANGELOG.md` | Unreleased entry |
