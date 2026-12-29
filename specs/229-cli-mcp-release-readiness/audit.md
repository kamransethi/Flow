# Audit: CLI/MCP release readiness (spec 229)

Date: 2026-12-26. Scope: everything in `CHANGELOG.md` `[Unreleased]` since
`v2026.12.2401`, CLI/MCP tests, docs parity, VSIX packaging and local checks.
No publish, registry call, tag or secret read; `CREDENTIALS.env` was never
opened.

## Verdict

**Ready to ship CLI/MCP in the next extension release after the normal
release gate and explicit publish approval; not ready to publish yet.** The
CLI/MCP feature set is complete, tested and packaged in the local VSIX. The
remaining blockers are the listing decisions (entity/provenance,
comparison-table comfort, listing fields), the clean-profile smoke run on a
release build and Kamran's explicit publish approval. The release checklist
artifact was removed from the public tree on 2026-12-28.

## 1. CHANGELOG vs specs/commits since v2026.12.2401

User-facing specs/commits since the tagged release:

| Spec / change | Changelog status |
| --- | --- |
| 217 CLI/MCP (PATH install, `flow mcp`, new write commands, doc content, search bodies, exit codes) | Added/Changed entries present; added `--version`/`help --help` flags and `new-note --type/--content/...` follow-up |
| 217 usability follow-up (BOM, MCP vault guard, property filter, missing targets, honest fresh index) | Covered by CLI/MCP entries; fresh-index wording and comments key fixed/tested in this spec |
| 203 review comments CLI missing exit + docs alignment | Covered (review comments already in 2026.12.2301; CLI exit 1 listed in Changed) |
| 216/218/219 docs site rewrite, dark theme, copy cleanup | Covered; added SEO metadata/Search Console/GoatCounter + website privacy note |
| README/community/About update flag refresh | Covered in Changed/Fixed |
| 220 tracker/wiki brand cleanup | Internal/test fixture scrub; no user-facing changelog entry needed |
| 222/223 finish/gate queue, 224 hero alive lines, 225/226 growth analysis, 228 growth record | Harness/internal or docs-analysis only; no extension changelog entry needed (docs-site hero/SEO covered above) |
| 214/215 viewer/tour fixes | Already in or before 2026.12.2401; no Unreleased claim found |

Conclusion: no unreleased user-facing extension change is missing after the
new `Unreleased` entries in this branch. Internal harness changes are
intentionally not in the extension changelog.

## 2. CLI/MCP test coverage

Focused suites: `src/__tests__/cli/{cli,usability,quickWins,mcp,reviewCommentsCli}.test.ts`,
`src/__tests__/core/graph/{noteContent,reviewCommentsQuery}.test.ts`,
`src/__tests__/services/{cliInstall,mcpClientConfig}.test.ts`,
`src/__tests__/features/cliCommands.test.ts`,
`src/__tests__/architecture/cliBuildIdentity.test.ts` — 11 focused suites /
75 tests passed before the gate (see final gate stamp in the merge commit).

| Area | Coverage |
| --- | --- |
| Write commands | `cli.test.ts` / `usability.test.ts`: `fix-link`, `add-tag`, `set-property`, `new-note` (content/type/template/dry-run/traversal), `update-note`/`append-note` (`--content`/`--from-file`/`--stdin`, `--expected-mtime`, dry-run, path refusal), `link`, implicit-cwd refusal, BOM frontmatter |
| MCP | `mcp.test.ts`: initialize/ping/tools list/call, Tolaria contracts + Flow extras, session vault guards, argument validation, error results, and a new end-to-end newline-delimited stdio loop test (`runMcpServer`) covering initialize, notification, tools/list and tools/call; `mcpClientConfig.test.ts` covers client entry shapes, JSONC preservation, permissions and invalid-config refusal |
| `cliInstall` PATH/shims | `cliInstall.test.ts`: POSIX + Windows launcher scripts (Node 20 check + editor fallback), PATH planning for `:`/`;`, case/quotes/raw Windows value, POSIX profile marker and fish syntax, real `.bash_profile`/`.zshrc`/fish writes, Windows `flow.cmd` shim, Linux/macOS/Windows platform paths, `inspectCli` status |
| Same-version refresh | New test: changing `dist/cli/flow.cjs` at the same version refreshes the installed copy, identical rerun is unchanged, wasm-only change refreshes, a stale/corrupt installed `flow.cjs` at the same version is repaired from the bundle |
| Repair | New test: deleting installed wasm and shim then reinstalling repairs both (`changed: true`), next install is idempotent; `Flow: Install flow CLI` command/activation/Doctor covered in `cliCommands.test.ts` |
| Uninstall | **No uninstall feature exists** (spec 217 only shipped install/repair; activation re-installs and `Flow: Install flow CLI` repairs). Not added here to avoid new command surface; follow-up only if product wants an uninstall command. |
| Version/help/errors | `quickWins.test.ts`: `--version`/`-V` text + JSON, build formula, `help --help`/`--help`, every command help lists flags, docs parity, did-you-mean/usage for commands (including `mcp`) and flags, unified `Unknown flag` wording, exit 1 + JSON error shape, fresh human index wording; `mcp.test.ts` asserts `serverInfo.version` is `CLI_VERSION`, not `1.0.0`; `architecture/cliBuildIdentity.test.ts` proves build-cli defines/`FLOW_CLI_BUILD`/git-SHA/`dev` identity (release-script builds stamp the pre-release parent commit because the release commit is created after packaging) |
| Comments key | `reviewCommentsQuery.test.ts` + `reviewCommentsCli.test.ts`: success, missing and ambiguous all use `file` (the spec 203/217 success contract); missing/ambiguous no longer emit `doc` |

Residual risk (same as spec 217): the live Windows registry write plus
`WM_SETTINGCHANGE` is covered by pure logic and injected tests, not a live
registry test in this environment; macOS/Linux profile writes are exercised
against temp home files.

## 3. Docs parity

- Help now documents every accepted global flag (`--workspace`, `--json`,
  `--help`/`-h`, `--version`/`-V`, `--flag=value`, `--`), lists real examples
  instead of promising missing ones, supports `flow help --help`, and appends
  global flags to per-command help (MCP documents its own `--workspace`/
  `--help`).
- README and `docs/site/04.ai/02.agent-tools-and-cli.md` now both mention
  `flow --version`, help forms and same-version bundle refresh; examples
  match working flags. `quickWins.test.ts` asserts README/docs contain the
  new flags.
- ADR 0037 records the installed-vs-bundled hash refresh and version/build injection;
  CHANGELOG lists the quick wins.
- Fact-check on "index says Indexed when fresh": current source already
  printed `Index up to date` (fixed in the spec 217 follow-up); the installed
  stale copy predated that fix. Regression test now pins the human wording
  and JSON `reindexed: false`.

## 4. Packaging, secrets and size

Local check ran `npm run package` in the feature worktree (builds release
bundles and packages a local VSIX into gitignored `releases/`; no publish).
It stamped a temporary date version `2026.12.2601` and restored
`package.json`; the VSIX is not committed.

- `npm run build:release:no-test` + `verify-build` passed: critical CLI
  symbols present, `vsce ls` forbidden-file check passed (no scratch,
  credentials or `.env`), no release sourcemaps, all bundle byte budgets
  passed.
- The `dist/cli/flow.cjs` release size measured **291687 bytes**; its old budget
  (280576) was stale from before spec 217 grew the CLI. Updated deliberately
  in `scripts/lib/bundleBudgets.js` to **321536** bytes (measured + 10%,
  rounded up to the next KiB) with the measured comment.
- VSIX: **1003 files, 36.51 MB** (`releases/gpt-ai-markdown-editor-2026.12.2602.vsix`,
  final committed branch HEAD `9fc902e`; an earlier local check on `fc17038`
  produced 2026.12.2601 with identical contents/size);
  contents are `package.json`, `package.nls.json`, `README.md`,
  `CHANGELOG.md`, `LICENSE.md`, `THIRD_PARTY_LICENSES.md`, `icon.png`,
  `media/` and `dist/` (987 files). `.vscodeignore` keeps source, specs,
  docs, scripts, harness, maps and all `.env`/`CREDENTIALS.env` patterns out.
- Extracted VSIX inspection: `extension/dist/cli/flow.cjs` and
  `extension/dist/cli/sql-wasm.wasm` present; 0 `.map` files; 0
  `CREDENTIALS.env`/`.env` files. Running the extracted bundle:
  `flow 2026.12.2602 (build 9fc902e)`, `--version --json` gives
  `{"version":"2026.12.2602","build":"9fc902e"}`, and a piped
  `flow mcp` initialize/tools/list session returns `serverInfo` version
  `2026.12.2602` and 23 tools with exit 0.
- Clean-profile install smoke was planned in the release checklist artifact
  (removed from the public tree on 2026-12-28); not run against a live VS Code
  profile here because this session must not publish or alter a user profile.

## 5. Repo indexing noise (`dist/**`) — follow-up

Observed on the Flow repo before this branch: `flow index --workspace .`
indexed **540 documents**, including **6 under `dist/`**:
`dist/ooxml/THIRD_PARTY_NOTICES.md`, `dist/side-bundles/ofk-data/grammar.md`,
`dist/skills/flow-markdown/SKILL.md`,
`dist/skills/flow-presentation/SKILL.md`,
`dist/skills/flow-presentation/references/design-system.md`,
`dist/skills/flow-presentation/references/patterns.md`.

Assessment: CLI discovery uses `discoverVaultFiles` + shared
`isVaultPathExcluded` (node_modules, hidden folders, file types), not
`DEFAULT_LINK_GUARDIAN_IGNORE` (which lists `dist/`, `out/`, `build/`,
`docs/site/`, etc.). Applying the ignore list would also hide `docs/site/`
notes and diverge from the editor index; hardcoding build folders in the
shared rule would hide user notes stored there. **Decision: follow-up, not
in this quick-win spec.** Recommended next step: a small spec deciding
whether CLI/editor discovery excludes build outputs (`dist/`, `out/`,
`build/`) or applies `flow.linkGuardian.ignore` at index time, with a shared
`isVaultPathExcluded` test and a repo-fixture test.

## 6. Open blockers before any publish

1. Remaining spec 227 decisions: entity/copyright/provenance owner,
   comparison-table comfort, listing fields (categories/description/qna/
   gallery banner). Final display name recorded 2026-12-26: Flow Studio -
   Visual Markdown, Diagrams and Knowledge Management (verbatim; supersedes
   Flow Studio - Markdown, Drawing and Knowledge Management).
2. Listing-fix implementation for the approved display name, Icon C,
   metadata and README layout after those decisions.
3. Clean-profile install smoke on the release VSIX; `gate:release`.
4. Explicit Kamran publish approval for the version being cut.

Outside spec 227: GoatCounter email verification click and API token via
secure flow; SEO guide draft approval; 1280x640 social-preview draft
approval (no upload).
