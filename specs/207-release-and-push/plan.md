# Implementation Plan: release-and-push

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-22

## Approach

- Extend the existing harness lifecycle scripts with one shared `git push origin <base>` helper called at safe finish boundaries (standalone `finish-feature`, `wave-finish`, `chain-next`), leaving merge/cleanup flow intact and reporting recovery without rollback.
- Rebuild `scripts/release.mjs` around small pure helpers in `scripts/lib/` (credentials/product IDs, release plan) so preflight, product-id selection, identity-swapped packaging, registry publication and dry-run are testable with harness Jest.
- Rebrand current-tree identity/URLs/author text with mechanical replacements and update tests, workflow trigger, docs, skill and ADR.

## Architecture and contracts

- No app runtime/message contract changes; only `src/shared/urls.ts`, update/auto-install constants, package metadata and tests. Credentials stay in `scripts/lib/releaseCredentials.js` and are passed only via child process env (`VSCE_PAT`/`OVSX_PAT`). Release product IDs are `<publisher>.<name>`; PAT lookup prefers `VSCODE_MARKETPLACE_PAT_<PUBLISHER>` / `OPEN_VSX_PAT_<PUBLISHER>` then falls back to unsuffixed keys.
- The release script swaps only `package.json` publisher/name for extra identities under try/finally, restores before commit, and builds the release bundle once.

## Files and layers

- Identity/rename: `package.json`, `package-lock.json`, `package.nls.json` (verify), `README.md`, `LICENSE.md`, `CONTRIBUTING.md`, `SECURITY.md`, docs site config/pages/install scripts/theme, `src/shared/urls.ts`, `src/services/updateChecker.ts`, `src/services/autoInstaller.ts`, source `Author:` headers, tests/fixtures, `scripts/package.js`.
- Push: `harness/lib/gitPush.js`, `harness/bin/finish-feature.js`, `harness/bin/wave-finish.js`, `harness/bin/chain-next.js`, `.opencode/agents/flow-wave.md`, `AGENTS.md`, `harness/docs/WORKFLOW.md`, tests (`harness/tests/gitPush.test.ts`, `waveCli.test.ts`, `factorySkills.test.ts`).
- Release: `scripts/release.mjs`, `scripts/lib/releaseCredentials.js`, `scripts/lib/releasePlan.js`, `scripts/package.js`, `package.json` devDependency `ovsx`, `.github/workflows/release-docs.yml`, `.agents/skills/flow-release/SKILL.md`, `harness/docs/WORKFLOW.md`, `harness/README.md`, new ADR, tests under `harness/tests/`.
- Test layer: Layer 1 Jest / harness Jest.

## Risks and out of scope

- Registry publication is irreversible per version; tokens must be for the new `flux-software` publisher/namespace and legacy the old personal publisher if publishing both. Owner must create accounts/PATs and move GitHub repo/Pages; real releases are not run in this task.
- `gh` must be installed/authenticated on the machine before release; `ovsx` is added as a devDependency.
- Git history keeps the old author identity; only current files and future repo-local commits change.
