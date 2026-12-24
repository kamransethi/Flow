# Review — specs/214-tour-viewers

**Reviewed diff**: `9229300..ede45e0` (branch `tour-inline-viewers`), base SHA `9229300`.
**Reviewer**: one bounded fresh subagent session `ses_d59b9e543ffeeHjTONuK2Ku2SG` (read-only, ~25 tool calls), files inspected: the full diff plus `src/editor/handlers/linkedContentHandler.ts`, `src/webview/extensions/LinkedContentNode.ts`, `src/webview/extensions/contentRenderers/*`, `src/features/featureTour.ts`, `src/webview/extensions/customImage.ts`, `src/webview/utils/markdownLink.ts`.

## Scope

- Tour delivery: `src/features/featureTour.ts`, `src/shared/editorCommandMeta.ts`, `src/shared/messageTypes.ts`, `src/webview/core/appCommands.ts`, `src/editor/handlers/uiHandlers.ts`, `.vscodeignore`, `README.md`, test helper `src/__tests__/helpers/featureTourRepo.ts`.
- Link rules and previews: `src/webview/extensions/linkedContentExternalParser.ts`, `customImage.ts`, `LinkedContentNode.ts`, `contentRenderers/documentRenderer.ts`, `spreadsheetRenderer.ts`, `types.ts`, `documentRenderer.css`, `src/webview/core/editorExtensions.ts`, `src/webview/utils/markdownLink.ts`.
- Phase 3–4 (shared viewer header, inline Office/PDF viewer cores, split code editor, shared presentation stage) are intentionally not in this diff; tasks T009–T016 stay open.

## Findings and resolutions

| Severity | Location | Finding | Resolution |
| --- | --- | --- | --- |
| High | `src/webview/extensions/contentRenderers/documentRenderer.ts`, `LinkedContentNode.ts` | Registering `html`/`pdf`/`office`/`openflow` made `LinkedContentNode.parseMarkdown` claim ordinary fenced code blocks with those languages (e.g. ` ```html `). | Fixed: `ContentRenderer.previewOnly` flag set on the document renderers; `parseMarkdown` skips `previewOnly` formats and empty-content previews are allowed only for them. Regression test added in `src/__tests__/integration/linkImageRules.test.ts`. |
| Medium | `src/editor/handlers/linkedContentHandler.ts` | External `.docx`/`.pptx`/`.pdf` blocks decoded the whole binary as UTF-8 and posted it to the webview. | Fixed: `readLinkedFileForWebview` returns `""` for those extensions; the preview-only card renders without the payload. |
| Low | `src/webview/extensions/contentRenderers/spreadsheetRenderer.ts` | `.tsv` rows were fixed only in `renderPreview`; copy/export shipped raw tab text. | Fixed: TSV copy/export converts rows to CSV; `parseContent` still splits CSV, rows for TSV are computed in `renderPreview`. |
| Low | `src/webview/extensions/customImage.ts` | `![](file.txt)` in a sentence saves back as `![file.txt](file.txt)` because the link needs visible text. | Deferred: the Markdown serializer injects rendered children through a placeholder, so an empty-alt fallback link has no visible text to wrap. Non-empty alts round-trip unchanged; recorded as residual risk. |
| Low | `src/webview/extensions/linkedContentExternalParser.ts` | `?`/`#` suffixes prevented a preview (`file.pdf#page=2`). | Fixed: extension lookup strips query/fragment; test added. |
| Low | `src/features/featureTour.ts` | Validation happened inside the write loop; fixed backup name; recursion on Retry; no fetch timeout. | Fixed: two-pass validation before writing, unique backup suffix, Retry loop (no recursion), 60 s fetch timeout via `AbortSignal.timeout`. |
| Low | `src/webview/core/uiDomEmbedCard.ts` | Adding new `EmbedType` members changed an accepted production surface (spec 201 evidence). | Fixed before landing: reverted the union change; document renderers use the existing `document` embed type. |

## Tests run after fixes

- `npx jest` focused: `featureTour`, `uiHandlers`, `appCommands`, `editorCommandMeta`, `packaging`, `linkedContentExternalParser`, `linkedContentRoundTrip`, `embedCardRoundTrip`, `linkImageRules`, `documentRenderer`, `auxMoreMenu` — all passing.
- `npm run lint:all` — green (the previously failing acceptance check was resolved by keeping `uiDomEmbedCard.ts` unchanged and matching the recorded CRLF hash for the untouched `graph-2d-renderer.ts` surface, cf. spec 213 feedback).
- `npm run lint:arch`, `lint:css`, `lint:docs`, `lint:specs`, `lint:message-contracts` — green.

## Residual risk

- Phase 3–4 remain open (shared header actions, real inline Office/PDF viewer cores, resizable split editor for D2/Graphviz/OFK, shared presentation stage, mockup/acceptance evidence).
- Empty-alt `![]()` fallback links normalise their alt on save as described above.
- `graph-2d-renderer.ts` needed CRLF in the worktree to match the existing acceptance evidence hash (known friction from spec 213).
