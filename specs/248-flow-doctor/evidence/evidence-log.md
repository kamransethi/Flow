# Evidence log: flow-doctor

## Branch and commits

- Base: `develop` `6b8d912` (clean, 0/0 vs `origin/develop` at start).
- Branch: `flow-doctor` (worktree `.opencode/worktrees/flow-doctor`).
- Implementation commits: `33a1309` (feature), `ab1b9a5` (review fixes); docs/evidence commit follows.
- Spec: `248`.

## Focused checks

- `npm run typecheck` — pass (twice, including after review fixes).
- `npm run lint` — pass.
- `npm run lint:all` — pass (all linters including typecheck, eslint, lint:css, arch, cycles, docs, specs, acceptance, evals, untracked, encoding, ratchet, dead-code).
- `npm run docs:build` — pass (VitePress build complete).
- Focused Jest (14 suites, 201 tests) — pass:
  `doctorReport.test.ts`, `doctorCli.test.ts`, `usability.test.ts`, `quickWins.test.ts`, `toolRegistryParity.test.ts`, `toolCatalog.test.ts`, `languageModelTools.test.ts`, `documentExportDoctorCheck.test.ts`, `gitUtils.test.ts`, `pythonEnv.test.ts`, `diagramCli.test.ts`, `cliInstall.test.ts`, `doctorChecks.test.ts`, `doctorSettingsHandler.test.ts`.
- CLI/MCP suites (`cli.test.ts`, `mcp.test.ts`) — 22 tests pass.
- Settings Doctor regression: existing Settings Doctor suites above pass after moving detection onto `src/core/graph/doctorTools.ts` + shared Chrome/CLI status/vault helpers.
- One concurrent usability run failed the existing fresh-index assertion while two Jest processes ran at once; reran isolated (`usability.test.ts`) and passed 7/7.

## Full gate

- `npm run gate` on branch head first failed at the Jest level on two unrelated real-git suites:
  - `src/__tests__/features/gitSync/gitRestoreService.realgit.test.ts` (`explains plainly when the latest share was someone else's`: `git pull --rebase` leaves CRLF-modified files, so `localPending` wins over `notOwn`).
  - `src/__tests__/features/gitSync/gitRecovery.realgit.test.ts` (`puts saved changes back on retry`: stash pop fails under CRLF conversion).
- Reproduced both in isolation on the clean `develop` main checkout (`6b8d912`): pre-existing Windows environment failure caused by system Git config `C:/Program Files/Git/etc/gitconfig core.autocrlf=true`; repository `.git/config` sets `core.autocrlf=false`.
- Re-run of full gate with `GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.autocrlf GIT_CONFIG_VALUE_0=false` (matching the repo's own config) — pass: `build:debug`, `lint:all`, `test`, `test:playwright:smoke`, `test:visual`, `test:e2e:smoke`; HEAD stamped. Feedback fragment records the Windows gitSync friction.

## Release CLI bundle delta

- Baseline `develop` `6b8d912` release CLI (`npm run build:cli:release` in main checkout): `dist/cli/flow.cjs` = **381,968 B** (existing budget 321,536 B; baseline already +60,432 B over).
- Branch `ab1b9a5` release CLI (same command in worktree): `dist/cli/flow.cjs` = **398,768 B**.
- Delta: **+16,800 B (+4.40%)**; branch is +77,232 B over the 321,536 B budget. No new dependencies or host services entered the CLI bundle; added bytes are the shared vscode-free doctor core + metadata/fixes (`doctorReport.ts`, `doctorTools.ts`, `chromeExecutable.ts`, `cliStatus.ts`, `vaultDetection.ts`) already limited to `src/core/graph/` modules.

## Real `flow doctor` output on SHITBOX

Command: `node dist/cli/flow.cjs doctor` in the worktree root (release bundle, exit 1 because the machine's PATH `flow` is 2026.12.2902 while this bundle is 2026.12.2701 build `ab1b9a5`):

```text
Flow doctor (schema 1) - flow 2026.12.2701 (build ab1b9a5) on windows

CHECK                     STATUS   VERSION / PATH                                                      ENABLES                                                                                   FIX
------------------------  -------  ------------------------------------------------------------------  ----------------------------------------------------------------------------------------  -----------------------------------------------------------------
Flow CLI *                warn     2026.12.2902 (C:\Users\DK\AppData\Local\.flow\bin\flow.cmd)         The flow command on PATH for terminals, scripts and agents (version and PATH resolution)  In VS Code run: Flow: Install flow CLI (then open a new terminal)
Node.js *                 ok       24.12.0 (C:\Program Files\nodejs\node.exe)                          Node >= 22 runs the Flow CLI launcher and npm diagram tools (mmdc, Excalidraw CLI)        -
git *                     ok       2.53.0 (C:\Program Files\Git\cmd\git.exe)                           Save to Git, file history and shareable repo links                                        -
Mermaid CLI (mmdc)        missing  -                                                                   Renders Mermaid diagrams to PNG/SVG/PDF from the CLI                                      npm install -g @mermaid-js/mermaid-cli
D2                        ok       0.12.0 (C:\Users\DK\AppData\Local\Programs\D2\d2.exe)               Renders D2 diagrams (preview, validation and SVG export)                                  -
Graphviz DOT (dot)        ok       16.1.2 (C:\Program Files (x86)\Graphviz\bin\dot.exe)                Renders Graphviz DOT diagrams (preview, validation and SVG export)                        -
draw.io CLI               missing  -                                                                   Renders draw.io diagrams to images                                                        winget install --id Jgraph.Draw -e
Excalidraw CLI            missing  -                                                                   Exports .excalidraw and Mermaid drawings to PNG/SVG                                       npm install -g @excalidraw/cli
LibreOffice (soffice)     missing  -                                                                   PowerPoint fidelity checks and Office file workflows                                      winget install --id TheDocumentFoundation.LibreOffice -e
Chrome / Chromium / Edge  ok       159.0.8154 (C:\Program Files\Google\Chrome\Application\chrome.exe)  Word/PDF export and Puppeteer-based Mermaid rendering                                     -
Workspace / vault         ok       (C:\Apps\GitHub\Flow\.opencode\worktrees\flow-doctor)               Flow vault context for flow commands run from this folder                                 -

Findings:
- Flow CLI: flow on PATH reports 2026.12.2902, this CLI is 2026.12.2701 (core)
- Mermaid CLI (mmdc): mmdc not found on PATH
- draw.io CLI: draw.io not found on PATH
- Excalidraw CLI: excalidraw not found on PATH
- LibreOffice (soffice): soffice not found on PATH

Summary: 6 ok, 1 warn, 4 missing; core failures: 1 (exit 1).
Fix commands are for windows; flow doctor --json includes macOS, Windows and Linux fixes.
Docs: https://kamransethi.github.io/Flow/docs/ai/diagram-tools
Install diagram tools (windows): irm https://kamransethi.github.io/Flow/install-tools.ps1 | iex
* core check: a failure exits non-zero; optional tools only warn.
```

`flow doctor --json` excerpt (same machine, exit 1; stable schema version 1):

```json
{
  "schemaVersion": 1,
  "cli": { "version": "2026.12.2701", "build": "ab1b9a5" },
  "platform": "windows",
  "ok": false,
  "exitCode": 1,
  "summary": { "ok": 6, "warn": 1, "missing": 4, "coreFailures": 1 },
  "docsUrl": "https://kamransethi.github.io/Flow/docs/ai/diagram-tools",
  "installer": {
    "macos": "curl -fsSL https://kamransethi.github.io/Flow/install-tools.sh | bash",
    "windows": "irm https://kamransethi.github.io/Flow/install-tools.ps1 | iex",
    "linux": "curl -fsSL https://kamransethi.github.io/Flow/install-tools.sh | bash"
  },
  "checks": [
    {
      "id": "flow-cli",
      "label": "Flow CLI",
      "core": true,
      "status": "warn",
      "version": "2026.12.2902",
      "path": "C:\\Users\\DK\\AppData\\Local\\.flow\\bin\\flow.cmd",
      "detail": "flow on PATH reports 2026.12.2902, this CLI is 2026.12.2701",
      "fixes": {
        "macos": "In VS Code run: Flow: Install flow CLI (then open a new terminal)",
        "windows": "In VS Code run: Flow: Install flow CLI (then open a new terminal)",
        "linux": "In VS Code run: Flow: Install flow CLI (then open a new terminal)"
      }
    },
    {
      "id": "node",
      "core": true,
      "status": "ok",
      "version": "24.12.0",
      "path": "C:\\Program Files\\nodejs\\node.exe",
      "fixes": {
        "macos": "brew install node",
        "windows": "winget install --id OpenJS.NodeJS.LTS -e",
        "linux": "brew install node"
      }
    }
  ]
}
```

(The real JSON contains all 11 checks; macOS/Windows/Linux fixes for draw.io are `brew install --cask drawio` / `winget install --id Jgraph.Draw -e` / `sudo snap install drawio`, and LibreOffice Linux is `sudo apt install libreoffice`.)

## Option A snapshot refresh (finish integration)

- Merged `origin/develop` `2802931` into `flow-doctor` as `d2acdab` (clean auto-merge; generated checks pass, parity 28/24).
- Merged-tree gate passed build/lint/Jest/Playwright smoke/E2E smoke and failed `test:visual` on 3 Windows snapshots; identical failures reproduced on clean `develop` main checkout at `2802931`.
- Visually inspected expected/actual/diff for each; per-snapshot verdicts in `specs/248-flow-doctor/evidence/visual-snapshot-verdicts.md`. Refreshed only those 3 snapshots via targeted Playwright `--update-snapshots` runs; no blanket update.

## Docs files changed

- `docs/site/04.ai/03.cli.md` — doctor section, per-OS/exit-code/JSON schema notes, `flow.chromePath`, MCP 24 tools, troubleshooting, next-release caveat.
- `docs/site/04.ai/04.diagram-tools.md` — Verify section now documents `flow doctor` (next release after 2026.12.2701) with Settings Doctor fallback.
- `docs/site/04.ai/02.agent-tools-and-cli.md` — regenerated capability listing includes `doctor`; LM count 24.
- `README.md`, `docs/adr/0016-host-agent-mcp-and-ai.md`, `docs/adr/0037-cli-path-and-mcp.md`, `CHANGELOG.md` — counts 28 capabilities / 24 tools, doctor description, shared core note.

## Residuals

- Release CLI bundle remains over the pre-existing 321,536 B budget (branch +77,232 B; delta from develop +16,800 B); RC budget decision is an owner/queue matter, not changed here.
- Plain Windows gate hits the pre-existing gitSync realgit `core.autocrlf` failures confirmed on clean develop; gate passes with the repo-matching `core.autocrlf=false` env override.
- Docs site deploy and extension publish are deferred to finish/release; no version bump, no merge/push to `develop`.
- Not run on macOS/Linux hardware; platform fix strings and shared detection are covered by unit tests.
