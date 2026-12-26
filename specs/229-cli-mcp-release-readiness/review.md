# Review — spec 229 cli-mcp-release-readiness

- **Scope**: branch `cli-mcp-release-readiness` against base `fc17038`
  (initial reviewed commit `5deee3f`, 32 changed/new files), plus the
  follow-up fixes committed on the same branch before the gate.
- **Reviewer**: one bounded fresh general subagent (`ses_d4ba9f87dffegIZFZpDk1typFT`),
  read-only, ~30 call cap, no nested agents; reviewed `git diff
  fc17038..5deee3f`, spec/plan, `cliInstall` trust boundary, CLI program/
  help/parse/version/mcp, review-comments query, build script, budgets,
  tests and docs/checklist.
- **Files inspected**: `specs/229-cli-mcp-release-readiness/{spec,plan,audit,release-checklist}.md`,
  `src/services/cliInstall.ts`, `src/cli/{version,didYouMean,parseArgs,program,help,mcp}.ts`,
  `src/core/graph/queries/reviewComments.ts`, `scripts/build-cli.js`,
  `scripts/lib/bundleBudgets.js`, `docs/adr/0037-cli-path-and-mcp.md`,
  focused tests and `scripts/release.mjs`.

## Findings and resolutions

| Severity | Finding | Resolution |
| --- | --- | --- |
| medium | `src/cli/program.ts` lines 256-262: `flow --help`/`-h` with no command printed the `help` command help instead of overall `HELP`. | Fixed during review follow-up: distinguish explicit `help` positional; `flow --help` prints overall help, `flow help --help` prints help-command help; `quickWins.test.ts` covers both. |
| low-medium | `src/services/cliInstall.ts` lines 340-355: `bundle-hash` marker recorded last install, so a corrupt/stale installed `flow.cjs` with intact marker was never repaired. Pending hash comparison also needed the installed read wrapped, and handoff still said marker. | Fixed: dropped the marker; compare sha256 of installed vs bundled `flow.cjs` + `sql-wasm.wasm`, catch unreadable installed hash as stale, repair stale/corrupt copy (tested). ADR/CHANGELOG/audit/handoff updated. |
| medium | `scripts/build-cli.js` lines 22-34, 58-59: AC-004 injection only manually verified, no Jest test. | Fixed: extracted pure `scripts/lib/cliBuild.js` (`cliDefines`, `buildIdentity`) used by build-cli; `architecture/cliBuildIdentity.test.ts` proves defines, `FLOW_CLI_BUILD` override, git-SHA and `dev` fallback; packaged VSIX check confirms real injected version/build. |
| low | `src/cli/program.ts` lines 63-100, 125-128: `mcp` missing from did-you-mean candidates; `flow --help mcp` dispatch limitation pre-existing. | Fixed suggestions to include `COMMAND_HELP` keys (`mc` → `mcp` tested). `flow mcp` remains dispatched in `main.ts` (`flow mcp --help`/`flow help mcp` work). |
| low | Release build identity stamps the parent commit because `release.mjs` builds before committing/tagging. | Documented in ADR 0037 (build-time SHA; `FLOW_CLI_BUILD` override) and audit; no release-script change. |
| low | Docs: ADR "(hash match)" wording; audit suite count vs list; spec proof command omitted new test; checklist mentioned nonexistent `flow doctor`. | Fixed: "hash mismatch"; counts updated to 11 suites/75 tests after rerun; proof command lists all suites; checklist says Flow Doctor check. |

## Tests run

- Focused Jest before the gate: 11 suites / 75 tests passed (`cli`, `usability`,
  `quickWins`, `mcp`, `reviewCommentsCli`, `reviewCommentsQuery`, `noteContent`,
  `cliInstall`, `mcpClientConfig`, `cliCommands`, `cliBuildIdentity`).
- `npm run typecheck`, `npm run lint`, `npm run lint:docs`, `npm run lint:specs`
  passed; `npm run lint:all`, local VSIX package check, bounded review and full
  `npm run gate` recorded in the final session report/stamp.
- Local VSIX check (no publish) recorded in [audit.md](audit.md) § 4.

## Residual risk

- Windows live user-PATH registry write + `WM_SETTINGCHANGE` remains
  pure/injected-test only (unchanged trust-boundary code; no PATH/profile
  write changes in this diff).
- Same-version refresh reads the installed `flow.cjs` + wasm (~2 MB) on each
  extension activation to compare hashes; minor cost, accepted for stale-copy
  correctness.
- Build identity is the commit SHA available at build time, which for
  `scripts/release.mjs` builds is the pre-release parent commit unless
  `FLOW_CLI_BUILD` is set; documented.
- `dist/**` repo indexing noise stays a recorded follow-up (not changed).
