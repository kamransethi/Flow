# Implementation Plan: manual-cli-diagram-install

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-21

## Approach

- Delete the managed install path: the managed diagram installer service, install progress helper, install message types/payloads, host install functions/registrations, webview install flow/client timers, installer tests.
- Simplify `src/shared/diagramFormats.json` CLI install metadata to `docsUrl`; update `scripts/generate-diagram-registry.js` validation/types and regenerate `src/shared/diagramRegistry.generated.ts`.
- Drop `canInstall` from `CliDiagramError` and managed-binary probing from `src/services/diagramCli.ts`; update Doctor hint.
- Reduce `src/webview/shared/cliDiagramInstall.ts` to the pure error-card model: not-installed returns **Open download page** + **Check again** (and hint), other codes keep **Retry** / **Edit diagram**.
- Update fence and file-editor call sites, tests, Playwright specs, docs, README and ADRs (new ADR 0028 amending 0021/0024).

## Architecture and contracts

- Removes message types `CLI_DIAGRAM_INSTALL`, `CLI_DIAGRAM_INSTALL_PROGRESS`, `CLI_DIAGRAM_INSTALL_RESULT` and their payloads; keeps render, docs and document messages.
- `CliDiagramError` keeps `docsUrl`, drops `canInstall`. `GeneratedCliInstall` becomes `{ docsUrl: string }`.
- No new storage; activation no longer sets a managed tools root.

## Files and layers

- Host services/shared: delete the managed diagram installer service and install progress helper; update `src/shared/cliDiagramTypes.ts`, `src/shared/payloads/cliDiagramPayloads.ts`, `src/shared/diagramFormats.json`, `src/services/diagramCli.ts`, `src/features/activation/editors.ts`.
- Host editor: `src/editor/cliDiagramHost.ts`, `src/editor/handlers/cliDiagramHandler.ts`, `src/editor/diagramCliFileEditor.ts`.
- Webview: `src/webview/shared/cliDiagramInstall.ts`, `src/webview/shared/cliDiagramClient.ts`, `src/webview/extensions/cliDiagram.ts`, `src/webview/cli-diagram-panel/index.ts`.
- Docs: README, `docs/site/03.diagrams/01.diagrams.md`, ADR 0021, ADR 0024, new ADR 0028, generated ADR index/catalog.
- Tests: Jest model/client/handler/file-editor/service/registry tests, Playwright panel/fence specs. Delete installer and installer-progress tests.

## Risks and out of scope

- Previously Flow-managed tools in `<globalStorageUri>/tools` are no longer discovered; they stay on disk. Users can add the CLI to PATH or reinstall from the vendor page.
- If the registry still requires managed artifacts, the generator validation breaks the build; the generator is updated with the schema.
- Out of scope: command runner/terminal install, package-manager automation, deleting old tool folders.
