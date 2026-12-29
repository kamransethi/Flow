# Feature Specification: diagram-tools-install-page

**Spec**: `242-diagram-tools-install-page`
**Mockup**: `(manual)`
**Created**: 2026-12-29
**Status**: Implemented (2026-12-29)
**Workflow**: spec-kit

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: publish a tabbed diagram-tools install page on the Flow docs site and serve reviewed one-line installer scripts for macOS/Linux and Windows, matching shipped v2026.12.2701 behaviour with neutral examples.
- **Scope**: `docs/site/public/install-tools.sh`, `docs/site/public/install-tools.ps1`, `docs/site/04.ai/04.diagram-tools.md`, `docs/site/.vitepress/theme/DiagramToolsInstall.vue`, `docs/site/.vitepress/config.mts`, `docs/site/.vitepress/theme/index.ts` and `specs/242-diagram-tools-install-page/`.
- **Assumptions / exclusions**: no published-skills claim; no Flow CLI PNG-render claim; Doctor is Flow: Open settings → Doctor and reports `mmdc`, `draw.io`, `d2` and `dot` plus Chrome/Chromium, not Node.js, Excalidraw CLI or LibreOffice; no extension publish, version bump or release tag; no `CREDENTIALS.env`; no model change or spending.
- **Confirmed paraphrase**: Kamran approved adding the installer page to the docs site on 2026-12-28; this lane owns a separate APPSERV worktree/branch, stays away from spec 221 and Phase 0, and finishes under the granted finish token with docs deploy after the merge lands.

## Approaches considered

- **Option 1**: separate static markdown pages per OS. Rejected: duplicates every table and command, no OS auto-detection.
- **Option 2**: one VitePress theme component with three accessible OS tabs, saved choice and existing `CopyCommand`, backed by reviewed installer scripts. Chosen: matches the existing `InstallCommand`/`CopyCommand` pattern and keeps the three tabs consistent.
- **Option 3**: publish the draft copy and scripts unchanged. Rejected: the draft referenced a nonexistent `flow doctor` CLI, claimed skills, and review found shell and PowerShell bugs.

## Problem

The docs site had no install guide or one-line scripts for the optional diagram CLIs, while the draft page referenced a `flow doctor` command that does not exist in the shipped CLI and described published skills that are not released.

## User scenarios

- A visitor on macOS, Windows or Linux opens the page, sees their OS tab selected, copies the one-liner or reads the inspect-first alternative, and can install one tool from the table instead.
- A user runs the installer repeatedly; present tools are reported instead of reinstalled, dry-run previews without failing, and the version report shows what is installed.
- A user checks Flow's own status in Flow: Open settings → Doctor and sees the diagram CLIs Flow actually probes.
- A developer or crawler loads the page and sees the title/description meta, JSON-LD, sitemap entry, one GSC meta and one GoatCounter script.

## Requirements

- **FR-001**: Serve `install-tools.sh` and `install-tools.ps1` at the site root: idempotent, no sudo on macOS/Linux, user-scope where supported, honest admin-prompt scope notes on Windows, `--dry-run`/`-DryRun` preview and `--with-office`/`-WithOffice` options, a version report, and fixed review defects.
- **FR-002**: Add the page at route `/docs/ai/diagram-tools` beside the CLI/MCP docs with a theme component containing macOS, Windows and Linux tabs (auto-detect OS, persist in localStorage, keyboard-accessible ARIA tabs, light/dark-safe styling); each tab has its one-liner, inspect-first link, tool table (Linux includes Homebrew and distro alternative), notes and uninstall; sidebar entry, rewrite, title/description meta, JSON-LD, sitemap inclusion, GoatCounter exactly once and an install CTA follow site conventions.
- **FR-003**: Match shipped v2026.12.2701 truthfulness: say agent workflows rather than published skills, state Flow CLI does not render diagrams to PNG yet, name Doctor as Flow: Open settings → Doctor with its actual reported tools, and keep examples neutral with no employer material.
- **FR-004**: Complete the harness lifecycle for this lane: owning spec scaffold, dependencies, full gate, `feature:finish` merge to develop, push branch and develop through the relay, docs deploy and live verification; no extension publish or version bump.

## Clarifications

- None; the approved brief and finish token fix scope, sequencing and release boundaries.

## Acceptance criteria

- **AC-001** (FR-001): Both scripts exist under `docs/site/public/`, bash syntax check and PSParser report zero errors, dry-run smoke exits 0 without installing anything, review fixes are present (bash 3.2 empty-array guard, dry-run npm preview, `dot -V` version report, robust Node major parsing, PATH append, broader browser detection), no `flow doctor` remains, and built script copies are byte-identical to the repo files.
- **AC-002** (FR-002): Built page at `/Flow/docs/ai/diagram-tools` contains title and description meta, JSON-LD, sidebar link, 3 tabs and 3 panels, OS-specific commands and tables including the Linux distro column, notes and uninstall, one GoatCounter script, one GSC meta, an install CTA, and its URL in the built sitemap.
- **AC-003** (FR-003): Page and script copy say agent workflows, state Flow CLI does not render diagrams to PNG yet, use Flow: Open settings → Doctor with the actual tool list, contain no published-skills claim or GSC/GoatCounter duplication, and contain no employer-specific material.
- **AC-004** (FR-004): Spec files pass `lint:specs`, `npm run docs:build` passes, full `npm run gate` is green and stamped, `feature:finish` merges into develop and the relay pushes branch and develop with 0 ahead/0 behind, docs deploy succeeds, and live checks show page and both script URLs return 200 with matching content and the sitemap includes the page (19 URLs after Phase 0).

## Out of scope

- Extension publish, version bump, tag or GitHub Release, Marketplace/Open VSX upload.
- Changing Flow extension code, Doctor checks or Flow CLI diagram rendering.
- Published skills library, spec 221 or Phase 0 worktrees/files, credentials or `CREDENTIALS.env`.

## Testing

- Layer: `harness/docs/TESTING.md § Which layer verifies your change?` — docs site build, built-HTML/sitemap checks, script parse and dry-run checks, and the harness gate. This branch runs the full tier because the scripts, Vue component and TypeScript config are not markdown-only documentation changes.
- Proof: `npm run lint:specs` (AC-004); `bash -n` and stub-brew dry-run smoke on APPSERV plus PSParser and `-DryRun` on SHITBOX (AC-001); `npm run docs:build` and built-page assertions (AC-001, AC-002, AC-003); `npm run gate` (AC-004); live URL/content/sitemap checks after deploy (AC-004).

## Files

| File | Role |
| --- | --- |
| `docs/site/public/install-tools.sh` | macOS/Linux Homebrew installer script |
| `docs/site/public/install-tools.ps1` | Windows winget/npm installer script |
| `docs/site/04.ai/04.diagram-tools.md` | Tabbed diagram-tools install docs page |
| `docs/site/.vitepress/theme/DiagramToolsInstall.vue` | Accessible OS tabs component with tables and notes |
| `docs/site/.vitepress/config.mts` | Route rewrite and sidebar entry |
| `docs/site/.vitepress/theme/index.ts` | Register the theme component |
| `specs/242-diagram-tools-install-page/spec.md` | Feature spec |
| `specs/242-diagram-tools-install-page/plan.md` | Implementation plan |
| `specs/242-diagram-tools-install-page/tasks.md` | Tasks |
| `specs/242-diagram-tools-install-page/checklist.md` | Checklist |
| `specs/242-diagram-tools-install-page/cost.md` | Cost row added by finish |
