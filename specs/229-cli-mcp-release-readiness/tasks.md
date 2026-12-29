# Tasks: cli-mcp-release-readiness

Spec: `specs/229-cli-mcp-release-readiness/spec.md`
Status: Implemented (2026-12-26)

- [x] T001 Record Kamran's 2026-12-26 CLI/MCP decision in the internal growth analysis record (removed from the public tree on 2026-12-28), `docs/analysis/phase-1-growth-status.md` and the listing-fix records (retained plan/tasks; removed records noted as removed); keep spec 227 Draft and publish gate unchanged (FR-001, AC-001)
- [x] T002 Audit Unreleased completeness vs specs since `v2026.12.2401`, CLI/MCP test coverage, docs parity, VSIX packaging/secrets/size and `dist/**` indexing noise; record findings/follow-ups in `specs/229-cli-mcp-release-readiness/audit.md` and update `CHANGELOG.md` (FR-002, FR-008, AC-002, AC-008)
- [x] T003 Add failing tests for CLI install same-version bundle refresh, repair/idempotency and PATH/shim coverage (FR-003, AC-003)
- [x] T004 Implement installed-vs-bundled hash refresh in `src/services/cliInstall.ts` with version-marker compatibility (FR-003, AC-003)
- [x] T005 Add failing tests for `--version`/`-V`, MCP initialize version, build identity injection and build-cli define (FR-004, AC-004)
- [x] T006 Implement CLI version/build identity in `src/cli/version.ts`, `main.ts`/`program.ts`, `mcp.ts` and `scripts/build-cli.js` (FR-004, AC-004)
- [x] T007 Add failing tests for help sync (`help --help`, flags, per-command global flags), did-you-mean, unified flag wording, usage hint and JSON errors (FR-005, FR-006, AC-005, AC-006)
- [x] T008 Implement help/docs updates, `help --help`, did-you-mean/usage helper and unified unknown-flag/command errors (FR-005, FR-006, AC-005, AC-006)
- [x] T009 Add failing tests for fresh human index wording and comments `file` key on success/missing/ambiguous; implement the non-breaking fix (FR-007, AC-007)
- [x] T010 Update README, docs site CLI page and ADR 0037 for `--version`, help/flags and installed-vs-bundled hash refresh; check docs parity tests (FR-002, FR-005, AC-002, AC-005)
- [x] T011 Write the release checklist artifact in this spec (later removed from the public tree on 2026-12-28) with every required release/listing/publish/rollback/verification item and link it from analysis docs/spec 227 (FR-009, AC-009)
- [x] T012 Run focused Jest suites, local VSIX package check (no publish), `lint:all`, bounded `flow-review`, full `npm run gate`, record results in audit/checklist, write handoff/feedback fragments, commit and run `npm run feature:finish` (FR-002, FR-010, AC-002, AC-010)
