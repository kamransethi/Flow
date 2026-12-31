# Flow review — crlf-lane-hygiene

## Scope

- Base: `128fdb08` (`origin/develop` before integration); implementation commits `8d099fb2` + follow-up `f621f4a0`; merged fresh `origin/develop` (`17ab5dd7`) at `490bc18f`.
- Reviewer session: fresh read-only `general` subagent `ses_d32a71d63ffea83E1M382mkryL` (no edits, no nested agents).
- Files inspected: full diff of `8d099fb2` and connected callers; follow-up was applied by the implementer from the findings and covered by focused tests.

## Findings and resolutions

1. **Medium** — `harness/tests/lineEndings.test.ts` `rawGit` inherited ambient `GIT_CONFIG_COUNT`/`KEY_*`/`VALUE_*`; under `scripts/release.mjs` LF env or a parent `GIT_CONFIG_COUNT=...` pin, the temp repo's local `core.autocrlf=true` was overridden and the CRLF proof assertion failed. **Fixed** in `f621f4a0`: `rawGit` strips `GIT_CONFIG_COUNT`, `GIT_CONFIG_PARAMETERS`, `GIT_CONFIG_KEY_*` and `GIT_CONFIG_VALUE_*` before spawning.
2. **Low** — `scripts/release.mjs` `run`/`capture` spread caller `opts.env` after the LF env; caller-supplied env could drop the pin. **Fixed**: `env` is set last from `lfGitEnv(execOpts.env || process.env)` / `lfGitEnv(opts.env || process.env)`. Same pattern applied to `scripts/deploy-docs.mjs`.
3. **Low** — Fixed `GIT_CONFIG_COUNT=1` overwrote inherited env-scoped Git config entries. **Fixed**: shared `scripts/lib/lfGitEnv.js` and `src/__tests__/helpers/gitEnv.ts` append `core.autocrlf=false` at the existing count; test covers preserving `safe.directory`.
4. **Low** — Regression coverage did not assert the `.gitattributes` shell/PowerShell rules, Jest config isolation, or `lfGitEnv`/`cleanGitEnv` behavior. **Fixed**: `lineEndings.test.ts` now checks both script rules, `jest.config.js` `GIT_CONFIG_NOSYSTEM`, config-entry preservation and LF checkout behavior.

## Verification

- Reviewer did not run the full gate (read-only brief).
- Implementer focused checks after fixes: `npx jest harness/tests/lineEndings.test.ts harness/tests/laneHygiene.test.ts --runInBand` (5 tests), real-git suites without parent `GIT_CONFIG_NOSYSTEM` (36 tests), harness start/finish/gate/releaseDryRun suites (42 tests), `lint:all`, `lint:docs`, `lint:specs`, `lint:acceptance`, `lint:encoding`.
- Residual risk: product-code git children in real-git tests still honor a user's global `~/.gitconfig core.autocrlf=true`; only the Windows system config is neutralized globally in Jest, and the four suites' helper passes an isolated global config. No Critical/High findings remain.
