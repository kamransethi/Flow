# Feature Specification: changelog-vsix-audit

**Spec**: `239-changelog-vsix-audit`
**Mockup**: `(manual)`
**Created**: 2026-12-29
**Status**: Implemented (2026-12-28)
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

- **Goal** (Kamran, 2026-12-28 20:15/20:24 EST): fix the changelog where it ships and answer whether the published VSIX is proper and complete; audit every copy's hashes and contents, manifest references, dependencies, the .md inventory and clean-profile install smokes, and surface one decision packet without publishing or replacing release assets.
- **Scope**: audit repo CHANGELOG, packaged VSIX changelog, GitHub Release asset + notes, Marketplace, Open VSX and gh-pages downloads; complete `[Unreleased]` (Flow Sheets, Flow Home v0, 235 P0, walkthrough); build a candidate VSIX from current develop with a build-only calendar version (repo `package.json` unchanged); fix the eager-JS budget overrun blocking that release build; run clean-profile install smokes for published v2026.12.2701 and the candidate; write the audit and A/B/C decision packet under this spec.
- **Assumptions / exclusions**: no publish, republish, release-asset or gh-pages replacement without Kamran's exact approval on version/evidence; `CREDENTIALS.env`/`.env` never read; neutral examples only; serial gate/finish through the FIFO queue; `releases/` is gitignored scratch.
- **Confirmed paraphrase**: execute briefs 3 and 4 together through the harness, report diffs/hashes/sizes/smoke evidence/residuals/final HEAD, and stop at the single decision packet.

## Approaches considered

- **Option 1 - edit CHANGELOG.md only and report**: fixes the repo but leaves the candidate changelog unverified in a binary.
- **Option 2 - complete Unreleased + build and inspect a candidate VSIX + smoke both published and candidate (chosen)**: proves the packaged changelog is fixed and the VSIX is complete without touching any published surface.
- **Chosen**: Option 2; `CHANGELOG.md` + spec artifacts plus the one build-script fix required by the candidate's eager-JS budget overrun (`charset: 'utf8'`); no app code change.

## Problem

The published v2026.12.2701 binary embeds the pre-cleanup changelog wording in all shipped copies (Marketplace, Open VSX, GitHub Release, gh-pages) while repo `CHANGELOG.md` is clean; `[Unreleased]` lacks Flow Home v0 and the rewritten walkthrough, and the performance entry carries internal detail. No one has verified every VSIX copy, manifest reference, runtime dependency, shipped `.md` file or clean-profile install against the published hash and current develop packaging.

## User scenarios

- As the owner, I can see the exact stale surface, the fixed Unreleased text, a candidate VSIX with the fixed packaged changelog and exact version/size/hash before choosing A, B or C.
- As a user installing from any channel, the VSIX contains every runtime asset it references and works in a clean profile; the .md inventory separates needed docs from droppable ones.
- As a maintainer, the changelog tests and gate stay green and no publish happens without explicit approval.

## Requirements

- **FR-001**: Audit all copies (Marketplace, Open VSX, GitHub Release asset, gh-pages latest + versioned, local retained 2701) and report SHA-256 + size, category/entry/size totals, largest entries, manifest/vsixmanifest path existence, runtime dependency and asset coverage, and exact `.md` inventory with needed/droppable/breaking verdicts.
- **FR-002**: Complete `CHANGELOG.md` `[Unreleased]` with Flow Sheets (verified), Flow Home v0 (Share strip/card/Workspace health, plain English), the 235 P0 user-facing summary, and the walkthrough rewrite; no banned guard terms, no internal cleanup/history entries; keep `changelogCut` format and links.
- **FR-003**: Build a candidate VSIX from current develop with a build-only calendar version (do not bump `package.json`), verify its packaged `changelog.md` is the fixed content, inspect it with the same audit, and record version, size, SHA-256 and build/gate evidence.
- **FR-004**: Run a clean-profile install smoke on published v2026.12.2701 and the candidate: fresh profile install, activation clean, Markdown note opens, Mermaid renders, Office/PDF viewers open, `flow --version` and MCP handshake succeed; candidate additionally checks Flow Sheets and Flow Home v0. Record evidence, noting published 2701 predates Sheets/panel v0.
- **FR-005**: Surface one decision packet (A publish new version, B replace downloads only, C wait for R1) with exact version/evidence and no execution; gate and finish through the FIFO queue.
- **FR-006**: Fix the release build gap found while building the candidate: current develop's eager JS (`extension.js` + `webview.js`) exceeded the owner-approved 7,700,000-byte P0 budget by 4,792 bytes after Flow Home v0; emit UTF-8 directly from the esbuild extension/webview builds instead of raising the budget, with a guard test.

## Clarifications

- Published v2026.12.2701 predates Flow Sheets, Flow Home v0 and the 235 P0 performance work; those features are expected only in the candidate.
- Marketplace delivers the same VSIX with HTTP gzip transport; hash comparison is after content-decoding.
- Local `releases/gpt-ai-markdown-editor-2026.12.2801.vsix` in the main checkout is a stale pre-cleanup candidate; it is not published and does not define the proposed version.

## Acceptance criteria

- **AC-001** (FR-001): `audit.md` carries the hashes/sizes table, contents summary, manifest/dependency checks and `.md` verdict.
- **AC-002** (FR-002): `CHANGELOG.md` Unreleased is complete; `changelogCut`, `copyGuards` and `listingManifest` tests pass and no banned term appears in repo or candidate changelog.
- **AC-003** (FR-003): candidate VSIX exists with version `2026.12.2801`, recorded size/SHA-256, fixed packaged changelog and clean audit; `package.json` stays `2026.12.2701`.
- **AC-004** (FR-004): smoke results for both VSIXs are recorded from the opt-in clean-profile run.
- **AC-005** (FR-005): `decision-packet.md` lists A/B/C with exact evidence; no publish/asset replacement happened; gate green through FIFO queue and merges to develop.
- **AC-006** (FR-006): release `verify-build.js` passes with eager JS <= 7,700,000 after the charset fix and `packaging.test.ts` guards `charset: 'utf8'` in both build scripts.

## Out of scope

- Publishing, republishing, replacing GitHub Release/gh-pages VSIX copies, bumping repo version, editing Marketplace/Open VSX listings.
- Production packaging code changes (none required by the audit).

## Testing

- Layer: documentation tier gate (markdown + spec lints + harness Jest), focused Jest for changelog cut/copy guards/listing manifest, release build `verify-build.js`, clean-profile VSIX smoke via opt-in Playwright run, VSIX audit script (scratch).
- Proof: `npx jest src/__tests__/architecture/changelogCut.test.ts src/__tests__/architecture/copyGuards.test.ts src/__tests__/architecture/listingManifest.test.ts src/__tests__/architecture/packaging.test.ts`, `npm run gate`, candidate audit output, smoke evidence JSON/log; mockup acceptance not applicable.
- `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `CHANGELOG.md` | Complete truthful `[Unreleased]` |
| `scripts/build-extension.js`, `scripts/build-webview.js` | UTF-8 output keeps eager JS under the 7,700,000-byte P0 budget |
| `src/__tests__/architecture/packaging.test.ts` | Guard for UTF-8 build charset |
| `specs/239-changelog-vsix-audit/spec.md`, `plan.md`, `tasks.md`, `checklist.md` | Spec artifacts |
| `specs/239-changelog-vsix-audit/audit.md`, `decision-packet.md` | Surface audit, VSIX verdict, smoke evidence and owner decision packet |
| `harness/state/feedback/2026-12-28-changelog-vsix-audit.md` | Harness feedback row |
