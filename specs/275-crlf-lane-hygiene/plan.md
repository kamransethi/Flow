# Implementation Plan: crlf-lane-hygiene

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-31

## Approach

- Add root `.editorconfig`; make `.gitattributes` explicit for LF text/scripts.
- Add `src/__tests__/helpers/gitEnv.ts` (`cleanGitEnv`) and pass its env in the four real-git test git wrappers; set `GIT_CONFIG_NOSYSTEM=1` in `jest.config.js` so test children ignore Windows system Git config; pin `-c core.autocrlf=false` in shared harness git helpers and release/deploy/fetch script git children.
- Add lane-exit rules to `AGENTS.md` and `.opencode/agents/flow-wave.md`; guard config and rules with harness Jest tests.

## Architecture and contracts

- No product runtime or message contract changes. Harness/scripts only; architecture layers untouched.

## Files and layers

- Root config: `.editorconfig`, `.gitattributes`, `jest.config.js`.
- Test helper: `src/__tests__/helpers/gitEnv.ts` + the four real-git suites under `src/__tests__/features/gitSync/` (focused regression).
- Harness/scripts: `harness/lib/worktreeCleanup.js`, `harness/lib/gitPush.js`, `scripts/release.mjs`, `scripts/deploy-docs.mjs`, `scripts/fetch-ofk-canvas-src.js`.
- Policy: `AGENTS.md`, `.opencode/agents/flow-wave.md`.
- Harness Jest: `harness/tests/lineEndings.test.ts`, `harness/tests/laneHygiene.test.ts`.

## Risks and out of scope

- Existing tracked files are already LF; no per-file conversion. Scripts outside this repo may still honor Windows Git defaults. OpenCode app behavior (background job UI) is unchanged; the repo rules prevent agents from triggering it.
