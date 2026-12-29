# Spec 251 serial finish — integration, budget, verify and VSIX evidence (2026-12-29)

## Integration

- Merged `origin/develop` `502db66c5eb45c0c49b0fe9738ef3b2c5c9dcd99` (includes flow-doctor 248, toolbar 249, left-panel 246, spec-221 regression) into `ofk-canvas-guards-slash-inserts` as merge commit `1454183`.
- **Conflicts**: none (clean auto-merge). Overlapping files both sides touched: `package.json`, `harness/checks/baselines/architecture-baseline.json`, `src/__tests__/architecture/flowHomeContributions.test.ts`; both sides preserved automatically.
- Re-derived generated output via `npm run generate:command-palette` (already up to date; both doctor LM tools and the OFK/diagram palette commands present). `lint:lm-tools`, `lint:tool-docs`, `lint:diagram-registry` green. Canonical registry parity stays 28 capabilities / 24 CLI / 24 MCP / 24 LM (`toolRegistryParity.test.ts`, `toolCatalog.test.ts` passed; doctor/CLI report tests passed).
- **Doctor OFK check fact-check**: merged `flow doctor` checks are flow-cli, node, git, mmdc, d2, dot, drawio, excalidraw, libreoffice, chrome, workspace (`src/core/graph/doctorReport.ts`); there is no OFK canvas check in merged develop to duplicate or conflict. The require-mode guards remain the single OFK canvas lock/stamp verification (`1e87d40c7e55797a09c3c407308b95a5912c8571`, `dist/ofk-canvas/flow-ofk-build.json`), and the doctor suites were rerun green.

## Diagram-viewer budget decision (ratchet-increase)

- Merged release build measured `dist/diagram-viewer.js` **179,621 bytes** against the 166,912 budget (+12,709); the growth is from toolbar 249 header items (not OFK — this lane does not touch the diagram viewer).
- Decision: raise the budget through the ratchet-increase process with measured evidence, not shrink toolbar UI or bypass verify. Commit `466527e` sets `scripts/lib/bundleBudgets.js` `diagram-viewer.js` to **197,632** (179,621 + 10% headroom, ceil to KiB) and carries a `Ratchet-increase:` reason line; `lint:ratchet-increase` passed. Eager JS 7,690,627 <= 7,700,000.
- `FLOW_REQUIRE_OFK_CANVAS=1 OPENFLOWKIT_SRC=<pinned checkout> GIT_CONFIG_NOSYSTEM=1 npm run verify-build:release` on the merged release dist -> **PASSED** (`no scratch output or credentials; OpenFlowKit canvas files listed`, every bundle within budget).

## VSIX proof (no publish, no version bump)

- Built with `FLOW_REQUIRE_OFK_CANVAS=1 OPENFLOWKIT_SRC=<pinned checkout> GIT_CONFIG_NOSYSTEM=1 node scripts/package-release.js --prebuilt` after the require verify; output to the worktree root as `gpt-ai-markdown-editor-2026.12.2701.vsix` (current package version, temporary manifest restored; not published/committed).
- Size 38,346,823 B; **1,008 entries**; `extension/dist/ofk-canvas/` **445 entries** (444 canvas files / 16,719,293 B plus the 236 B stamp).
- `extension/dist/ofk-canvas/index.html` present; all local refs present: `./assets/index-IoY48m-V.css` (4,165 B), `./assets/index-nWkAWNM5.js` (2,499,370 B), `./Logo_openflowkit.svg` (2,075 B).
- `extension/dist/ofk-canvas/flow-ofk-build.json` present with `lockVersion: 2.2.0`, `lockCommit`/`sourceHead: 1e87d40c7e55797a09c3c407308b95a5912c8571`, `fileCount: 444`, `totalBytes: 16719293`.
- Packaged extension manifest inside the VSIX has all 12 `onCustomEditor:<viewType>` activation events; no scratch/credential entries.

## Full merged-tree gate

- Pending result will be recorded in `evidence/scope2-3-verification.md` and the handoff after the require-mode gate on the integrated tree.
