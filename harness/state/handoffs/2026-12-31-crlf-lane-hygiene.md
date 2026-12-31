# 2026-12-31 - crlf-lane-hygiene (spec 275)

Root-caused Windows CRLF leakage and lanes hanging after final report; fixed at root without touching product code or the release lane.

## Evidence

- CRLF: Windows system Git config has `core.autocrlf=true`; Jest's jsdom `process.env` is a copy so real-git suites' `beforeAll` env never reached `execFileSync` children. Four `gitSync/*.realgit.test.ts` suites failed without parent `GIT_CONFIG_NOSYSTEM=1` (spec 244/248/260 feedback rows). Temp repos without `.gitattributes` checked out CRLF.
- Lane hang: OpenCode CLI log shows lane runs launched with `run --auto` prompts ("Exit promptly ... do not hang") and background jobs surviving final reports. `ses_d356` ("Docs overnight") auto-backgrounded an SSH loop after 120 s (shell `sh_2ca9e12fc0017uG6gk3JQQbYDt`, PID 28132 with child ssh PID 7352) at 05:41 UTC; its final report/idle was 06:08 UTC; the job stayed `running` for 12h. Killing the orphan at 18:25 UTC delivered a synthetic background-result that resumed the idle session. `ses_d32d0c3` ("Verify release") used `background: true` for `npm run release`, reported final text at 17:46 UTC, then was resumed by its completion at 18:12 UTC. `ses_d33b1db` ("Build fresh RC") has been stuck `BUSY` on a `question` tool call since 13:45 UTC.

## Changed

- Root `.editorconfig` (`root=true`, UTF-8, LF, final newline); `.gitattributes` explicit LF rules for text/sh/ps1.
- `jest.config.js` sets `GIT_CONFIG_NOSYSTEM=1` for test children; `src/__tests__/helpers/gitEnv.ts` passes clean Git env explicitly in four gitSync realgit suites.
- `harness/lib/worktreeCleanup.js`, `harness/lib/gitPush.js` pin `-c core.autocrlf=false`; `scripts/release.mjs`, `scripts/deploy-docs.mjs`, `scripts/fetch-ofk-canvas-src.js` pin LF Git env.
- `AGENTS.md` and `.opencode/agents/flow-wave.md` forbid `question` calls and lingering background jobs in unattended lanes, require timeouts (hard SSH timeout) and prompt exit with no pending tools.
- Regression guards: `harness/tests/lineEndings.test.ts`, `harness/tests/laneHygiene.test.ts`.
- Remediation: killed orphaned SSH loop PIDs 28132/7352 from the completed Docs overnight lane.

## Verification

- Focused: new harness tests 4/4; all four gitSync realgit suites 36/36 without parent `GIT_CONFIG_NOSYSTEM`; start/finish/gate/releaseDryRun harness suites 42/42; `lint:specs`, `lint:docs`, `lint:acceptance`, `lint:encoding` OK; pre-commit hooks OK.
- Full gate / review / finish results recorded in the finish report and `specs/275-crlf-lane-hygiene/review.md`.

## Next / residuals

- Existing tracked repo files were already LF; no per-file rewrites. OpenCode app job/UI behavior is unchanged (repo rules prevent agents from creating blocking jobs/questions). Spec 275 remains in `specs/275-crlf-lane-hygiene/`.
