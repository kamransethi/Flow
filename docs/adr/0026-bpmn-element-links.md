---
id: "0026"
title: "BPMN element links use a Flow extension element"
status: active
date: "2026-12-20"
related: ["0005", "0020"]
---

# ADR 0026 — BPMN element links use a Flow extension element

## Rule

Store one clickable Flow element link per BPMN element as a `<flow:link href="…"/>` child of that element's `bpmn:extensionElements`, using the Flow namespace `http://flow.local/schema/bpmn/1.0` and the moddle descriptor in `src/webview/bpmn-panel/bpmnLinks.ts`.

- **One value, standard extension container.** Keep at most one `flow:Link` value per element; preserve `bpmn:documentation` and every other extension value when adding, replacing or removing a link. Remove `extensionElements` only when the link was its only value.
- **One undoable command path.** Add and remove links through `modeling.updateProperties` and replace an existing href through `modeling.updateModdleProperties`, so undo/redo and file/block document dirty reporting stay in bpmn-js's command stack.
- **Accepted targets.** Accept `http://`, `https://`, `mailto:` and document- or workspace-relative file paths (optional `#anchor` for Markdown). Reject unsupported schemes such as `javascript:`, `file:` and `data:` in the webview and again in the host.
- **Host navigation stays shared.** External URLs and workspace paths open through `openExternalLinkUrl` and `openFileLinkTarget` in `src/editor/utils/linkNavigation.ts`, the same validated behavior used by Markdown links; link badges are editor-only overlays and never part of saved SVG previews.
- **Native BPMN link events remain separate.** `bpmn:LinkEventDefinition` catch/throw events stay the bpmn-js replace-menu feature; Flow element links are a Flow extension, not a BPMN link event.
- **Third-party tools may ignore it.** The XML stays valid BPMN 2.0, but other tools may ignore or strip unknown extension elements.

## Enforcement

- `src/__tests__/webview/panels/bpmnLinks.test.ts` checks the descriptor, validation, preservation of other extension values and add/replace/remove commands.
- `src/__tests__/playwright/bpmn-panel.spec.ts` checks the link popover, badge, host messages and saved XML/SVG separation.
- `src/__tests__/editor/handlers/modelerHandler.test.ts` and `src/__tests__/editor/diagramCustomEditors.test.ts` check panel and `.bpmn` editor link routing.

## Why

BPMN 2.0 has no hyperlink property, but it defines `extensionElements` for tool-specific data. A small moddle descriptor keeps link metadata structured, survives round-trips through bpmn-js, and avoids overloading documentation text or introducing a non-standard element. Reusing Flow's existing link navigation keeps scheme validation and relative-path behavior consistent with the Markdown editor.

## Consequences

- The Flow namespace and descriptor are part of the saved-file contract; changing the value type or namespace needs a new ADR.
- Rewriting an element's extension values must keep unrelated values and must not drop documentation.
- Export/preview surfaces stay static: they render BPMN DI but do not expose clickable link badges or host navigation.

## Alternatives rejected

- Overloading `bpmn:documentation` with a URL: mixes human docs with structured metadata and breaks round-tripping.
- A custom BPMN element or attribute outside `extensionElements`: invalid BPMN 2.0 XML.
- A host-only sidecar map keyed by element id: loses links when files move or are edited outside Flow.
