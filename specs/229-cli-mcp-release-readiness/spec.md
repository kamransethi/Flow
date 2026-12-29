# Feature Specification: cli-mcp-release-readiness

**Spec**: `229-cli-mcp-release-readiness`
**Mockup**: `(manual)`
**Created**: 2026-12-26
**Status**: Implemented (2026-12-26)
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

- **Goal**: Make the unreleased CLI/MCP surface safe to ship in the next extension release, then hand the Tier 1 listing fix a single release checklist. Kamran's 2026-12-26 decision: ship CLI/MCP in the next release, then the listing fix; do not publish the extension in this session; publish still waits for the release gate, the remaining listing decisions (entity/provenance, comparison comfort, listing fields) and Kamran's explicit approval.
- **Scope**: record the decision in the internal growth analysis record (removed from the public tree on 2026-12-28), `docs/analysis/phase-1-growth-status.md` and `specs/227-tier1-listing-fix/`; audit Unreleased completeness vs specs since `v2026.12.2401`; test and fix the CLI quick wins (same-version bundle-refresh install, `flow --version`/`-V` with build identity, help/doc parity and `help --help`, did-you-mean/usage/unified flag errors/stable JSON errors, fresh index wording, comments key consistency); audit tests/docs/VSIX packaging/secrets/size and run a local VSIX package check; write one release checklist artifact under this spec.
- **Assumptions / exclusions**: no publish, no registry API calls, no tags, no CREDENTIALS.env reads, no secrets; no listing metadata/README/icon/display-name edits (spec 227 remains Draft); existing `display-name-decision` worktree and local commits preserved. `flow --version` build identity comes from package version + git short SHA injected by `scripts/build-cli.js` (fallback `dev`); index `dist/**` noise is assessed and recorded as a follow-up unless a change is small/safe and spec'd. No new dependency, no webview/editor changes.
- **Confirmed paraphrase**: Owner task 2026-12-26: record the CLI/MCP decision, audit Unreleased completeness and packaging, implement the CLI quick wins test-first in a Flow spec, add one release checklist artifact, validate focused tests + `lint:all` + gate queue + `feature:finish`, and report audit verdict, fixes/test counts, gate/queue, commits and publish blockers. No publish or public post.

## Approaches considered

- **Chosen**: one spec (`229`) in one feature worktree for the decision record, audit, CLI quick wins and release checklist, with focused Jest tests first and one gate/finish cycle. The changes share one release-readiness theme and one review boundary (CLI install/PATH trust boundary).
- **Separate specs per task**: rejected — docs/list/fix/audit are small and coupled to one release decision; splitting adds finish cycles without reducing risk.
- **Bundle install refresh by mtime only**: rejected — copied extension files can keep mtimes or vary across package extraction; comparing sha256 of the installed and bundled files is deterministic and self-heals a stale copy without adding a second marker file. The existing `version` marker stays compatible.
- **Rename the `comments` success key `file` to `doc`**: rejected — breaks spec 203/217 FR-008/FR-009 contract and existing consumers; align the missing/ambiguous shape to the documented `file` key instead.
- **Apply `linkGuardianIgnore` or a fixed build-output exclusion to CLI indexing**: deferred — changes which user notes are searchable and diverges from the editor index; record as a follow-up with the measured `dist/**` finding instead of mixing it into quick wins.

## Problem

Kamran's CLI check on 2026-12-26 found the installed `flow` CLI stale at the same extension version because `src/services/cliInstall.ts` refreshes only when the `version` marker changes; documented `new-note` flags fail on the stale copy; there is no `--version`; help promises examples that do not exist and omits working flags; unknown commands/flags have no did-you-mean; flag errors use inconsistent wording; `flow index` wording/comments shape need checking; repo indexing picks up `dist/**`. Separately, the next-release decision and the listing publish blockers need one recorded home, the Unreleased changelog/tests/docs/packaging need an audit, and the release checklist is currently spread across analysis, spec 227 and release docs.

## User scenarios

- As a Flow user updating or rebuilding at the same extension version, opening VS Code refreshs the installed `flow` copy when the bundled CLI changed, and `flow --version` proves which version/build is installed.
- As a terminal user, `flow help`, `flow help <command>`, `flow <command> --help` and `flow help --help` agree with the working flags and examples, and a typo gets a did-you-mean plus a usage hint.
- As a script or agent, invalid flags and commands exit 1 with a stable message and `--json` errors on stderr as `{ "error": "..." }`; `flow index` honestly reports when the index is already fresh.
- As the owner, one checklist records the next release steps, the listing-fix blockers and the exact publish gate; nothing is published until the gate, remaining listing decisions and explicit approval are met.

## Requirements

- **FR-001**: Record Kamran's 2026-12-26 decision (ship CLI/MCP in the next release, then the listing fix; no publish now; publish waits for release gate + remaining listing decisions + explicit approval) in the internal growth analysis record (removed from the public tree on 2026-12-28), `docs/analysis/phase-1-growth-status.md`, and the listing-fix records (retained `specs/227-tier1-listing-fix/{plan,tasks}.md`; removed records noted as removed); keep spec 227 Draft with the four remaining decisions open.
- **FR-002**: Audit Unreleased completeness against specs/commits since `v2026.12.2401`; add any missing user-facing CHANGELOG entries (including the CLI quick wins); audit CLI/MCP test coverage (write commands, MCP stdio handshake/tools, cliInstall PATH/shim Windows/macOS/Linux, same-version refresh, repair/uninstall) and record gaps/fixes; audit README + docs-site parity with help/flags and update docs for the new flags; audit VSIX contents (CLI + MCP assets, `.vscodeignore`, `verify-build`, no secrets, bundle size/budget); record the audit in this spec folder and run a local VSIX package check without publishing.
- **FR-003**: `installCli` refreshes the installed CLI copy when the bundled CLI content changes even if the extension `version` is unchanged (compare sha256 of installed vs bundled files, keeping the existing `version` marker compatible); add a same-version activation/install test proving the copy updates and a second install is idempotent. Preserve PATH/shim behavior for Windows/macOS/Linux and add repair coverage (no uninstall feature exists).
- **FR-004**: `flow --version` and `flow -V` print the CLI version and build identity (`flow <package version> (build <git short sha|dev>)`; `--json` prints `{ version, build }`), injected by `scripts/build-cli.js`; `flow mcp` `initialize` reports the CLI version instead of hardcoded `1.0.0`.
- **FR-005**: Help matches working behavior: remove the false examples promise or add real examples, document all global/working flags (`--workspace`, `--json`, `--help`/`-h`, `--version`/`-V`, `--flag=value`), make `flow help --help` work, and show global flags/usage in per-command help where accepted; README and docs site stay in sync with help and CHANGELOG.
- **FR-006**: Unknown commands and flags produce a did-you-mean suggestion when close and a usage hint; all invalid/unknown flag errors use one consistent wording; errors exit 1 and `--json` errors print stable JSON on stderr (`{ "error": ... }`).
- **FR-007**: Fresh `flow index` human output states the index is up to date (regression-tested alongside JSON `reindexed: false`) and `flow comments` uses one consistent `file` key on success, missing and ambiguous results without breaking spec 203/217 contracts.
- **FR-008**: Assess CLI repo indexing noise (`dist/**`); implement only if small, safe and spec'd, otherwise record a follow-up note with the observed file count and recommendation.
- **FR-009**: Add one release checklist artifact in this spec (later removed from the public tree on 2026-12-28) covering version bump, changelog, README claims, Icon C, display name, provenance/entity blocker, comparison/listing fields, `gate:release`, clean-profile install smoke plan, Marketplace + Open VSX publish steps, docs deploy, rollback and post-publish verification; link it from the analysis docs and spec 227.
- **FR-010**: Validate focusing Jest suites for CLI/install/MCP/docs checks, `lint:all`, the full gate queue, bounded `flow-review` for the trust boundary, and `feature:finish` to merge/push `develop` cleanly; write handoff and feedback fragments.

## Clarifications

- Kamran's decision is recorded 2026-12-26: CLI/MCP ship next release, then listing fix; extension publish is not approved in this session. Remaining listing decisions stay open: entity/copyright/provenance, comparison-table comfort, listing fields. Icon C and final display name **Flow Studio - Visual Markdown, Diagrams and Knowledge Management** (2026-12-26, verbatim, 64 chars measured; supersedes Flow Studio - Markdown, Drawing and Knowledge Management) are resolved but not applied; the Visual + Diagrams SEO tweak is accepted.
- CLI/MCP is unreleased (`v2026.12.2401` does not include it), so the missing-comments key alignment is non-breaking for released users; success keeps `{ file, total, comments }` per spec 203/217.

## Acceptance criteria

- **AC-001** (FR-001): Decision text appears in the retained analysis status and listing-fix records (the records removed from the public tree are noted as removed); spec 227 status stayed Draft with remaining decisions listed; no publish/rename/icon/README/package edits.
- **AC-002** (FR-002): Audit record in `specs/229-cli-mcp-release-readiness/audit.md` lists CHANGELOG gaps, test coverage, docs parity, packaging/secrets/size findings, local VSIX check result and follow-ups; CHANGELOG includes all shipped user-facing changes; docs parity tests/checks pass.
- **AC-003** (FR-003): `cliInstall` test proves same-version changed bundle refreshes and identical rerun is unchanged; install test covers repair/idempotency and Windows/macOS/Linux path/shim behavior.
- **AC-004** (FR-004): Jest tests prove `--version` and `-V` (text and `--json`) output version + build, build script injects them, and MCP initialize reports the CLI version.
- **AC-005** (FR-005): Jest tests prove `flow help --help`, documented flags exist in help, per-command help/usage is shown, and README/docs match the documented flags.
- **AC-006** (FR-006): Jest tests prove did-you-mean for unknown command/flag, consistent `Unknown flag` wording, exit 1, and JSON error shape for parse/usage failures.
- **AC-007** (FR-007): Jest tests prove fresh human `flow index` says up to date and `comments` success/missing/ambiguous all carry `file`.
- **AC-008** (FR-008): `audit.md` records the `dist/**` indexing observation and follow-up decision; no unsafe exclusion added.
- **AC-009** (FR-009): The release checklist artifact (later removed from the public tree) had every required section/item and was linked from analysis docs/spec 227.
- **AC-010** (FR-010): Focused tests, `lint:all`, gate stamp, review record and `feature:finish` merge/push are green; handoff/feedback fragments present.

## Out of scope

- Publishing the extension, any registry token/credential read, tags, GitHub Release or docs deploy.
- Spec 227 implementation (README layout/metadata/keywords/icon/display name/provenance/comparison/listing fields).
- Editor/webview changes, semantic search, diagram/editor-context CLI parity, npm `flow-md-cli` publish, MCP UI panel.
- Excluding user build folders from the shared indexer or changing `linkGuardianIgnore` semantics without a dedicated spec.

## Testing

- Layer: Jest service/CLI/feature tests plus packaging/local VSIX checks (`harness/docs/TESTING.md § Which layer verifies your change?`).
- Proof: `npm test -- src/__tests__/cli/cli.test.ts src/__tests__/cli/usability.test.ts src/__tests__/cli/quickWins.test.ts src/__tests__/cli/mcp.test.ts src/__tests__/cli/reviewCommentsCli.test.ts src/__tests__/core/graph/reviewCommentsQuery.test.ts src/__tests__/core/graph/noteContent.test.ts src/__tests__/services/cliInstall.test.ts src/__tests__/services/mcpClientConfig.test.ts src/__tests__/features/cliCommands.test.ts src/__tests__/architecture/cliBuildIdentity.test.ts`; `flow-review`; `npm run lint:all`; `npm run gate`; local VSIX package check (no publish); AC-001..AC-010 mapped to these checks and `audit.md` (the release checklist artifact was later removed from the public tree).
- `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `specs/229-cli-mcp-release-readiness/{spec,plan,tasks,checklist,audit,review}.md` | Spec, audit, checklist and review evidence |
| `docs/analysis/phase-1-growth-status.md` | Decision record and checklist link |
| `specs/227-tier1-listing-fix/{plan,tasks}.md` | Retained listing-fix records; removed records noted as removed |
| `src/services/cliInstall.ts` | Bundle-hash refresh marker and install behavior |
| `src/cli/{main,program,help,parseArgs,version,didYouMean}.ts` | Version flag, help sync, did-you-mean, error wording, comments/index wording |
| `src/cli/mcp.ts` | MCP serverInfo version |
| `src/core/graph/queries/reviewComments.ts` | Consistent `file` key on missing/ambiguous results |
| `scripts/build-cli.js` | Inject version + build identity |
| `docs/adr/0037-cli-path-and-mcp.md`, `README.md`, `docs/site/04.ai/02.agent-tools-and-cli.md`, `CHANGELOG.md` | Docs parity and changelog |
| `src/__tests__/cli/*.test.ts`, `src/__tests__/services/cliInstall.test.ts`, `src/__tests__/core/graph/reviewCommentsQuery.test.ts` | Regression tests |
| `harness/state/handoffs/`, `harness/state/feedback/` | Session handoff and feedback fragments |
