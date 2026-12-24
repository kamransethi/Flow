---
id: "0031"
title: "BPMN.io modeler engines"
status: active
date: 2026-12-22
---

# ADR 0031 — BPMN.io modeler engines

## Rule

DMN and Forms use the bpmn.io engines on the shared spec 196 modeler seam:
`dmn-js` for DMN (DRD and decision tables) and `@bpmn-io/form-js` for Forms
(designer and live renderer). Each format registers a thin adapter on the
shared `ModelerPanel` chrome and ships its own bundle; no host plumbing or
per-format message types are added.

- **Pinned dependencies.** `dmn-js` 18.2.0 and `@bpmn-io/form-js` 2.3.0 are
  exact dependencies in `package.json`; the shared DMN modeler engine's own
  minified distribution is 1,090,115 bytes.
- **Per-format bundles (ADR 0008).** `src/webview/dmn-panel/` builds to
  `dist/dmn-panel.js` + `dist/dmn-panel.css`; `src/webview/form-panel/` builds <!-- lint-docs-ignore -->
  to `dist/form-panel.js` + `dist/form-panel.css` (Phase C). Each entry imports the
  shared panel core (`src/webview/components/ModelerPanel.tsx`,
  `src/webview/core/modelerPanel*.ts`) and lazy-loads its engine so library
  mode only publishes the format's preview global (`flowDmnPreview`; Forms
  render live in the main webview with no preview global).
- **Measured bundle cost.** Release build 2026-12-22: `dmn-panel.js`
  1,584,396 bytes and `dmn-panel.css` 72,877 bytes (budgets 1,742,848 and
  80,896 in `scripts/lib/bundleBudgets.js`). Isolated minified esbuild
  measurement of `@bpmn-io/form-js` 2.3.0: `FormEditor` 1,283,556 bytes and
  `Form` 576,886 bytes; the final `form-panel.js` and `webview.js` increments
  are measured and budgeted when each entry lands.
- **Same seam, same contracts.** DMN and Form content stays an opaque string
  on the `MODELER_*` family (`format: DiagramFormatId`, field `content`).
  DMN XML reuses the `flow-preview` comment codec and offscreen SVG preview
  round trip; Forms use the live-render embed path (no SVG cache).
- **Styling.** Both engines' stock stylesheets load in the `widgets` cascade
  layer; adapter stylesheets restyle their `--bio-*` variables and SVG
  presentation attributes with Flow tokens in the `features` layer, following
  `src/webview/bpmn-panel/bpmn-dark.css`.

## Enforcement

- `npm run lint:arch` (`raw-create-webview-panel`, `raw-init-injection`,
  `literal-message-type`), `npm run generate:diagram-registry` and
  `lint:diagram-registry` for the `dmn`/`form` descriptors and custom editors.
- `scripts/verify-build.js` enforces `scripts/lib/bundleBudgets.js` on release
  builds, including the `dmn-panel.js`/`dmn-panel.css` rows and later Forms
  rows; `npm run generate:skills` keeps the ```dmn/```form skill entries.
- Jest: `src/__tests__/webview/panels/dmnPanel.test.tsx`,
  `src/__tests__/extensions/contentRenderers/embedCardRenderers.test.ts`,
  `src/__tests__/extensions/linkedContentDerivedPreview.test.ts`, plus the
  Forms counterparts when they land.

## Why

Both engines share the bpmn.io stack (diagram-js/moddle APIs, didi injection,
theme variables) with bpmn-js, so the registered provider, `MODELER_*`
contract, embed card and chrome already fit them with little glue. A real
second format also tests the spec 196 seam. One bundle per format keeps DMN's
heavy modeler out of Forms and the main editor, and exact pins keep the
vendor CSS/API behaviour reproducible.

## Consequences

- `webview.js` grows when the Forms live renderer is imported; that budget is
  measured and raised deliberately, or the renderer lazy-loads.
- Vendor styles ship in the panel CSS bundles and must be re-themed when
  engines upgrade.
- DMN element links (ADR 0026) and Form submissions stay outside this
  adoption.

## Alternatives rejected

- Copying the BPMN panel per format: recreates the drift spec 196 removed.
- One combined dmn-js + form-js bundle: both payloads load for either surface.
- Non-bpmn-io engines: separate injector, moddle, styles and export paths.
- Using bpmn-js for DMN: BPMN XML/DI only; no DRD or decision-table model.
