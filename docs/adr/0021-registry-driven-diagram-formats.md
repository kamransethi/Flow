---
id: "0021"
title: "Registry-driven diagram formats"
status: active
date: "2026-12-20"
amendedBy: ["0024", "0028"]
---

# ADR 0021 — Registry-driven diagram formats

## Rule

Diagram formats are declared once in `src/shared/diagramFormats.json`: fence, file extensions, adapter kind, descriptor and optional CLI descriptor with install metadata. `npm run generate:diagram-registry` generates `src/shared/diagramRegistry.generated.ts` and the `flow.cliDiagram` custom editor entry in `package.json`; `lint:diagram-registry` fails when either is stale and `lint:all` runs it.

- **Three tiers.** Webview engines, side-bundle engines and external CLIs share the registry. A `kind: "cli"` row gets a fenced block, a preview-first custom text editor and CLI rendering with no per-format renderer code. Embedded and side-bundle formats keep their adapter modules and use the same row metadata.
- **One CLI seam.** `src/core/graph/diagramCli.ts` builds every descriptor from the registry, probes availability on PATH, queues renders with a concurrency cap, caches successful output by content hash, cleans temp files and returns a shared error taxonomy (`not-installed`, `render-failed` with line diagnostics, `timeout`, `input-too-large`, ...). `src/services/diagramCli.ts` re-exports it and registers the host Doctor check; its subprocess calls go through `src/core/graph/uvRuntime.ts`. No other production file invokes a registered diagram CLI directly.
- **Preview-first files.** `.d2`, `.dot` and `.gv` open in the `flow.cliDiagram` custom editor with the rendered preview first and an editable source pane beside it. `TextDocument` is the source of truth, so dirty state, save, revert and hot exit behave like other custom text editors.
- **Manual CLI install.** CLI rows carry only a `docsUrl` for the project's download page (ADR 0028). Flow does not download or install tools; users install the CLI from that page or their package manager and put it on `PATH`.
- **Agent feedback loop.** `flow_validate_diagram`, `flow_get_diagram` and `flow_diagram_syntax` accept the CLI format ids (`d2`, `dot`) through the same CLI seam, so an agent's validation run is the same renderer Flow previews.
- **Errors and install UI.** Fence cards and the file editor share one error shape: a missing CLI offers **Open download page** and **Check again** (which invalidates the probe cache and re-renders), render failures offer Retry or Edit diagram, and errors stay in place without hiding the editable source.

## Enforcement

- `scripts/generate-diagram-registry.js --check` (`lint:diagram-registry`, part of `lint:all`) and `src/__tests__/shared/diagramRegistry.test.ts` validate the registry, generated module and custom editor associations.
- `lint:arch` `diagram-cli-seam` derives allowed command names from the registry and rejects direct invocations outside `src/core/graph/diagramCli.ts`; `src/__tests__/architecture/layeringGuardrails.test.ts` covers the rule.
- `src/__tests__/services/diagramCli.test.ts` covers registry rendering, cache, errors and diagnostics; `src/__tests__/editor/handlers/cliDiagramHandler.test.ts`, `src/__tests__/webview/shared/cliDiagramInstall.test.ts` and `src/__tests__/features/llm/cliDiagramChecks.test.ts` cover the note, error-card and agent paths; `src/__tests__/webview/cliDiagramFence.test.ts` covers the fence parser.

## Why

Adding D2 and Graphviz DOT by hand would have copied the existing Mermaid/draw.io export list, fence descriptor, custom editor, message pair, doctor check and agent tool branches. A flat JSON registry validated by one generator keeps the fence, editor association, CLI invocation and error capabilities in one row, while the CLI-only adapter means future text formats need no renderer code. Linking to each project's download page keeps Flow out of tool distribution while giving users an actionable path on every platform.

## Consequences

- A new CLI format is a registry row plus regenerated outputs, but a new *interactive* engine still needs a webview or side-bundle adapter.
- A CLI format needs a working `docsUrl` so the error card can link to install help; a registered CLI still must exist on `PATH` before it can render.
- `lint:all` gains a generated-file parity check; changing `diagramFormats.json` without running the generator fails.

## Alternatives rejected

- TSV for the registry: flat cells could not carry nested install artifacts or arg arrays safely.
- Runtime TSV/JSON loading that registers editors dynamically: VS Code editor associations, command contributions and webview bundles are build-time artifacts.
- Per-format CLI descriptors, message types and handlers: duplicates the seam and makes each new format touch many files.
- Flow-managed downloads or auto-executed installers: repeated download failures and per-platform artifact maintenance outweighed the convenience; manual install from the vendor page is the supported path (ADR 0028).
