# Plan: mmd-file-viewer

## Sections

- Approach
- Steps
- Risks

## Approach

Registry-first: declare `.mmd` on the Mermaid row, teach the generator and `diagramFormats.ts` the file-editor format set (CLI diagrams + Mermaid), load the bundled Mermaid runtime only for Mermaid documents, render in the existing preview-first panel with inline SVG.

## Steps

1. Registry + generator + regenerated package.json/generated TS; display name.
2. Host format resolution + conditional `mermaid.min.js` asset.
3. Panel Mermaid render branch reusing `renderDiagramSource` + `parseSvgMarkup`.
4. Jest + Playwright regression tests; escaped-defect log; changelog.
5. Visual Electron proof (Mac, APPSERV), full gate, serial finish merge/push. No publish.

## Risks

- Bundle budget for `cli-diagram-panel.js` (imports Mermaid theme config): measure release build; bump budget only with measured justification.
- Inline SVG labels: verify foreignObject text visible in screenshot, not just DOM.
