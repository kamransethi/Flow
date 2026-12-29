---
id: "0028"
title: "Manual CLI install for D2 and Graphviz DOT"
status: active
date: "2026-12-21"
amends: ["0021", "0024"]
---

# ADR 0028 — Manual CLI install for D2 and Graphviz DOT

## Rule

Flow does not download, extract or install diagram CLIs. A missing CLI error card links to the format's vendor download page and offers **Check again**.

- Registry rows keep only `install.docsUrl` under `src/shared/diagramFormats.json`; no artifact URLs, versions or checksums.
- The CLI seam `src/core/graph/diagramCli.ts` probes only commands on `PATH` (`src/core/graph/toolProbe.ts`; host wrappers in `src/services/` re-export both); no `<globalStorageUri>/tools` root.
- Fence cards and the preview-first file editor share `src/webview/shared/cliDiagramInstall.ts`: **Open download page** posts `cliDiagramOpenDocs` (`src/editor/cliDiagramHost.ts` opens `docsUrl` externally) and **Check again** sends a recheck render that invalidates the probe cache.
- No install message types, progress payloads, downloader or install state machine exist.

## Enforcement

- `npm run lint:diagram-registry` requires only an https `docsUrl` for CLI install metadata; `src/__tests__/shared/diagramRegistry.test.ts` asserts docs-only install metadata.
- `src/__tests__/webview/shared/cliDiagramInstall.test.ts`, `src/__tests__/editor/handlers/cliDiagramHandler.test.ts`, `src/__tests__/playwright/cli-diagram-panel.spec.ts` and `src/__tests__/playwright/cli-diagram-fence.spec.ts` cover the manual flow.

## Why

Flow's managed downloads for D2 and Graphviz DOT repeatedly stalled or failed inside the extension host, leaving users in a retrying install state; fixing the downloader added retry, timeout and artifact maintenance for little benefit. Opening the vendor page and rechecking PATH works on every platform and leaves tool installation to the tool's own installer.

## Consequences

- Platforms without a download link still offer **Check again** for manual installs.
- Tools previously placed in Flow's storage are no longer discovered; they remain on disk.
- A terminal or command-runner installer would need its own decision and trust review.
