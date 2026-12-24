# Feature Specification: manual-cli-diagram-install

**Spec**: `194-manual-cli-diagram-install`
**Mockup**: `(manual)`
**Created**: 2026-12-21
**Status**: Implemented (2026-12-21)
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

- **Goal**: When D2 or Graphviz DOT is missing, Flow's diagram error card offers **Open download page** and **Check again** only; the user installs the CLI themselves (vendor page or package manager) and Flow rechecks it.
- **Scope**: Remove the one-click managed download end to end: installer service, install progress messages and timers, webview install flow, `managed` artifact URLs/checksums and `version` in `src/shared/diagramFormats.json`, `canInstall` on `CliDiagramError`, and the UI Install/Retry-install actions and progress bar. Keep `docsUrl`, the render path, `Check again` (cache-bypassing recheck), the card's **Open download page** overflow action, and Doctor reporting of installed CLIs.
- **Assumptions / exclusions**: Downloads for D2 and Graphviz DOT failed repeatedly in the extension host; the owner prefers manual install over further download work. Do not add a terminal/command runner, package-manager automation, or delete tool files already installed under `<globalStorageUri>/tools`. No mockup HTML: contained error-state change on an existing shared component.
- **Confirmed paraphrase**: Owner approved "Delete managed install entirely" and the manual download-page flow in chat on 2026-12-21.

## Approaches considered

- **Option 1**: Hide the Install action only, keep installer service and messages. Smaller diff but leaves dead code, dead messages and pinned downloads that still need maintenance.
- **Option 2**: Run vendor install scripts (`curl … | sh`) via a reusable command runner and open a terminal. Cross-platform command tables per format, arbitrary remote code execution, interactive prompts and PATH reload issues; deferred.
- **Chosen**: Option 1's scope expanded to delete the managed download machinery entirely (option selected by the owner). The card keeps the vendor download page as the path to install and `Check again` to pick up the CLI.

## Problem

The D2 and Graphviz DOT error cards offer a one-click managed download that stalls or fails in the extension host; retries leave the user stuck in a permanent "Installing…" / retrying state. A download page link plus a recheck works on every platform and keeps the pinned download surface out of Flow.

## User scenarios

- As a user with D2 missing from PATH, I open a `d2` fence or `.d2` file, see "D2 CLI is not installed" with a hint to install it, choose **Open download page**, install D2, then choose **Check again** and the preview renders.
- As a user on a platform without a download page entry, I still see **Check again** after installing manually.
- As a user with a broken diagram, I still see **Retry** / **Edit diagram**, unchanged.

## Requirements

- **FR-001**: A `not-installed` CLI diagram error card offers **Open download page** (when the format has a `docsUrl`) and **Check again**, with the hint "Install it from the download page or your package manager, then choose Check again."; no Install, Retry install, progress bar or install state exists in the webview model.
- **FR-002**: **Open download page** sends `cliDiagramOpenDocs` and opens the registry `docsUrl`; **Check again** sends a render request with `recheck: true`, which invalidates the CLI availability cache before probing PATH.
- **FR-003**: Flow carries no managed diagram CLI installer: no installer service, install progress helper, install message types/payloads, `canInstall` error field, managed artifact URLs/checksums, or activation wiring for a tools root. `diagramFormats.json` CLI install metadata is `docsUrl` only and the generated registry/package contributions are regenerated.
- **FR-004**: Render failures and other error codes keep the existing **Retry** / **Edit diagram** path; Doctor's missing-CLI fix hint points to the download page and Check again; user docs, README and ADRs describe manual install.

## Clarifications

- Owner chose full deletion over hiding the Install button (2026-12-21).

## Acceptance criteria

- **AC-001** (FR-001): `src/__tests__/webview/shared/cliDiagramInstall.test.ts` asserts the not-installed model returns only `Open download page` and `Check again`, with the manual-install hint; render errors still return `Retry`; `src/__tests__/playwright/cli-diagram-panel.spec.ts` and `src/__tests__/playwright/cli-diagram-fence.spec.ts` assert the rendered card has no Install button and clicking **Open download page** posts `cliDiagramOpenDocs`.
- **AC-002** (FR-002): `src/__tests__/editor/handlers/cliDiagramHandler.test.ts` asserts `cliDiagramOpenDocs` opens the registry URL and a `recheck` render invalidates availability; the Playwright specs assert **Check again** posts a `cliDiagramRender` with `recheck: true` and renders the reply.
- **AC-003** (FR-003): `npm run lint:diagram-registry` passes after regeneration and `src/__tests__/shared/diagramRegistry.test.ts` asserts every CLI format has an https `docsUrl` and no managed artifacts; `npm run typecheck`, `npm run lint:message-contracts`, `npm run lint:dead-code` and `npm run lint:arch` pass with the installer files and install message types removed.
- **AC-004** (FR-004): `src/__tests__/services/diagramCli.test.ts` asserts missing CLI errors carry `docsUrl` without `canInstall`, Doctor fixHint names the download page; `npm run lint:docs`, `npm run lint:adr-catalog` and `npm run lint:specs` pass.

## Out of scope

- Terminal/command-runner installs, package-manager automation, auto-download.
- Deleting leftovers in `<globalStorageUri>/tools`.
- Changing render, caching, export or agent-tool behaviour beyond removing `canInstall`.

## Testing

- Layer: `harness/docs/TESTING.md § Which layer verifies your change?` — Jest unit/model/handler tests plus Playwright webview specs and the full gate.
- Proof: `npm test -- src/__tests__/webview/shared/cliDiagramInstall.test.ts src/__tests__/editor/handlers/cliDiagramHandler.test.ts src/__tests__/services/diagramCli.test.ts src/__tests__/shared/diagramRegistry.test.ts`; `npm run test:playwright -- cli-diagram`; `npm run lint:all`; `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `specs/194-manual-cli-diagram-install/spec.md` | This spec |
| `specs/194-manual-cli-diagram-install/plan.md` | Implementation plan |
| `specs/194-manual-cli-diagram-install/tasks.md` | Task checklist |
| `specs/194-manual-cli-diagram-install/checklist.md` | Requirements checklist |
