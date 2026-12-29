# Implementation Plan: cli-mcp-release-readiness

Spec: `specs/229-cli-mcp-release-readiness/spec.md`
Status: In progress

## Approach

1. Record the decision in the two analysis docs and spec 227 files (Draft status, four remaining decisions still open, publish gate unchanged, no implementation edits to listing metadata).
2. Audit: compare commits/specs since `v2026.12.2401` with `CHANGELOG.md`; inspect CLI/MCP tests; compare README/docs help and flags; inspect `.vscodeignore`, `verify-build.js`, `packaging.js`, bundle budget; run a local VSIX package check (no publish) and inspect contents; record `audit.md`.
3. CLI install: compare sha256 of bundled `dist/cli/flow.cjs` + `sql-wasm.wasm` with the installed pair, plus the `version` marker; copy when the version differs, hashes differ, or installed files are missing. Keep `version` file format. Test same-version bundle change + identical rerun idempotency + version bump + missing files + stale installed copy repair.
4. Version identity: `scripts/build-cli.js` defines `__FLOW_CLI_VERSION__` from package.json and `__FLOW_CLI_BUILD__` from `git rev-parse --short HEAD` (fallback `dev`); `src/cli/version.ts` reads them with dev fallbacks; `runCli` handles `--version`/`-V` (text + `--json`); MCP initialize uses CLI version.
5. Help and errors: sync HELP/COMMAND_HELP with working flags; add `help --help`; append global flags line to command help; consistent `Unknown flag`/`Unknown command` wording with closest-match did-you-mean and usage hint; preserve exit 1 and `--json` stderr `{ error }`.
6. Index/comments: add tests pinning fresh human `Index up to date` and comments `file` key on success/missing/ambiguous; change missing/ambiguous query results from `doc` to `file` (non-breaking per spec 203/217).
7. Docs parity: update README/docs CLI page for `--version`, `--help`, examples and comments shape; update ADR 0037 for installed-vs-bundled hash refresh/version identity; add CHANGELOG entries.
8. Release checklist: one release checklist artifact in this spec (later removed from the public tree on 2026-12-28) covering version bump, changelog, README claims, Icon C, display name, provenance/entity blocker, comparison/listing fields, `gate:release`, clean-profile smoke plan, Marketplace/Open VSX publish steps, docs deploy, rollback, post-publish verification; link from analysis docs and spec 227.
9. Validate focused tests, local VSIX package, `lint:all`, bounded `flow-review`, `npm run gate`, handoff/feedback fragments, commit and `feature:finish`.

## Files and layers

- CLI adapter (`src/cli/`), vscode-free services (`src/services/cliInstall.ts`), shared query (`src/core/graph/queries/reviewComments.ts`), build script (`scripts/build-cli.js`), tests, docs/analysis/spec/ADR/CHANGELOG.
- No webview/editor/shared-layer changes; `src/cli/` keeps the ADR 0023 import boundary and no new dependency.

## Testing layer

Jest unit/service/CLI tests for behavior; local VSIX package + content inspection for packaging; docs/spec lints; full gate (build:debug, lint:all, Jest, Playwright smoke, E2E smoke) and flow-review for the PATH/profile trust boundary.

## Risks

- The `dist/cli/flow.cjs` bundle budget may need a deliberate re-measure after new version/help code; release build fails if over budget, so measure `build:cli:release` and update the budget comment/size only if needed.
- Windows PATH registry write/`WM_SETTINGCHANGE` remains code/test-verified only (same residual risk as spec 217); macOS/Linux profile/fish paths covered by service tests.
- Changing comments missing-shape `doc` to `file` is safe for unreleased CLI/MCP and documented spec 203/217 success contract; no success key rename.
- `dist/**` indexing noise left as a recorded follow-up to avoid hiding user notes or diverging from the editor indexer.

## Out of scope

Publishing, registry credentials, listing implementation (spec 227), icon/display-name/README/package metadata edits, shared indexer exclusion changes, new dependencies.
