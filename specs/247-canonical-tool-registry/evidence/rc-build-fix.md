# Spec 247 RC build fix — 2026-12-29

Branch `spec-247-rc-build-fix`, base `origin/develop` `6b8d91271ade2d32e3de754c2a64e68ea804b671`.

## Failure

RC release build on SHITBOX at `6b8d912` failed `verify-build`:

- `dist/cli/flow.cjs` measured 381,968 bytes against the 321,536-byte budget in `scripts/lib/bundleBudgets.js` (+60,432). Spec 247's canonical tool registry ships capability descriptions and examples in CLI help, so the CLI bundle grew.
- `scripts/verify-build.js` still required the `Obsidian-style` marker in `dist/cli/flow.cjs`; spec 247's registry-generated help dropped that phrase.

## Fix

- **CLI budget (measured, not shrunk):** only four registry capabilities are not CLI commands (one LM-only `semantic_search` and editor context, plus MCP-only `attach_vault`/`list_vaults`); the growth is the canonical registry data and generated help itself, not an LM-only string block that can be tree-shaken safely. Raised only `dist/cli/flow.cjs` to 420,864 bytes (`381,968` measured 2026-12-29 + 10 percent headroom, rounded up to the next KiB per the file's policy). No other budget changed.
- **Stale verify marker:** replaced `Obsidian-style` with `Workflow recipes`, a current critical CLI help phrase present in the built bundle (grep proof: one occurrence in `dist/cli/flow.cjs`); kept the `cli-storage` marker.
- **Windows docs deploy quoting:** `scripts/deploy-docs.mjs` now runs `execFileSync('gh', ['release', 'download', ...(tag ? [tag] : []), '--pattern', '*.vsix', '--dir', DOWNLOADS_DIR], { stdio: 'inherit', cwd: ROOT })` instead of building a shell string. Tag handling and the warn-and-continue `try/catch` are unchanged; push via `origin` is unchanged. No test home exists for `deploy-docs.mjs`; the change is covered by a focused syntax check and the release script source assertions.

## Verification

- `npm run build:cli:release` and `stat -c '%s' dist/cli/flow.cjs`: 381,968 bytes (matches Windows measurement).
- `grep -c 'Workflow recipes' dist/cli/flow.cjs`: 1; `grep -c 'cli-storage' dist/cli/flow.cjs`: 2.
- Focused Jest (`bundleBudgets`, `releaseScript`) and `node --check scripts/deploy-docs.mjs`: see session report.
- Full gate on the final branch HEAD: results and timings are recorded in the gitignored session report; the HEAD stamp is left by the gate run.
