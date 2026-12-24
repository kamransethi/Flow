/**
 * Author: Flux Software
 *
 * Shared pattern for mounting a REAL, interactive `Editor` in jsdom against
 * the production extension set — for tests that need live commands
 * (`editor.commands.setContent(...)`, `editor.getMarkdown()`, real
 * transactions), not just a schema.
 *
 * Why this exists
 * ----------------
 * `productionSchemaMarkdownFidelity.test.ts` established that mounting a
 * live `Editor` against the FULL output of `buildEditorExtensions()` fails
 * in jsdom — but that suite only ever needed `getSchema()` + a
 * `MarkdownManager`, never a live editor, so it never had to solve the
 * mounting problem itself.
 *
 * Investigation (see task-2-report.md) found the failure is not "many
 * extensions are broken" — exactly ONE extension in the full list has no
 * real ProseMirror behavior under jest's module mocks:
 * a (since removed) drag-handle wrapper, which jest mapped (via `moduleNameMapper`)
 * to a module mock,
 * a stub object `{ configure, extend, name }` with no real `addProseMirrorPlugins`.
 * `normalizeExtensionPluginList` can't fix this because the stub isn't a real
 * `Extension` to begin with (`.config` is `undefined`). When TipTap tries to
 * reconfigure the ProseMirror `EditorState` with this fake extension's
 * (nonexistent) plugin, `prosemirror-state` throws
 * `TypeError: Cannot read properties of undefined (reading 'state')`.
 *
 * Merely filtering out extensions with no `.config` is NOT sufficient on its
 * own — a second extension elsewhere in the full list also breaks live
 * mounting in jsdom even though it passes the `.config` check (not
 * identified further since it isn't needed for this feature). So this
 * helper does not try to produce "the full production list minus one
 * broken entry" — instead it takes an EXPLICIT ALLOWLIST of extension
 * names and keeps only those, verified to mount and round-trip markdown
 * correctly (see testEditorHelper verification in task-2-report.md).
 *
 * The allowlisted extensions are the REAL, production-configured instances
 * returned by `buildEditorExtensions()` — not parallel hand-rolled copies.
 * This matters because e.g. the `table` extension carries the real
 * `displayMode` attribute and custom `renderMarkdown`/`parseMarkdown` from
 * `editorExtensions.ts`; re-declaring it in a test would silently drift
 * from production behavior.
 *
 * Usage for later tasks
 * ----------------------
 * Call `buildPanelsTestEditor()` for the table/panels baseline. If a task
 * needs another extension that's already wired into `buildEditorExtensions`
 * via `src/webview/extensions/index.ts` (e.g. a new panels command
 * extension), pass its `.name` in `extraExtensionNames` — do NOT construct
 * extensions separately and pass instances, since that defeats the purpose
 * of exercising the real, production-wired configuration.
 *
 * If mounting still throws "Cannot read properties of undefined" for a new
 * name you add, that extension is one of the other jest-mocked/broken ones;
 * leave it out of the allowlist (the live-editor test doesn't need every
 * production extension to exercise one feature's markdown round-trip).
 */
import { Editor } from "@tiptap/core";
import {
  buildEditorExtensions,
  type EditorExtensionContext,
} from "../../../webview/core/editorExtensions";
import { createEditorState } from "../../../webview/core/editorState";

/**
 * Extensions verified to mount as a REAL, interactive `Editor` in jsdom:
 * starter nodes/marks, the markdown pipeline, and the full table stack
 * (table/tableKit/tableCell/tableHeader — tableRow comes from tableKit).
 */
const BASE_EXTENSION_NAMES: readonly string[] = [
  "starterKit",
  "markdown",
  "table",
  "tableKit",
  "tableCell",
  "tableHeader",
];

/** Minimal context satisfying `buildEditorExtensions`'s signature for tests. */
function testExtensionContext(): EditorExtensionContext {
  const state = createEditorState();
  state.ui.floatingFormattingBar = document.createElement("div");
  return {
    state,
    scheduleTocPaneSelectionRefresh: () => {},
    lowlight: {
      listLanguages: () => [],
      registered: () => false,
      highlight: () => ({ type: "root", children: [] }),
      highlightAuto: () => ({ type: "root", children: [] }),
    } as never,
  };
}

/** Extra options for {@link buildPanelsTestEditor}. */
export interface BuildPanelsTestEditorOptions {
  /**
   * A DOM element to mount the editor into — needed when a test must query
   * decorated/rendered DOM output (e.g. `element.querySelector(...)`).
   * Omit for tests that only need commands/schema/markdown, matching the
   * existing no-arg behavior.
   */
  element?: HTMLElement;
}

/**
 * Build a real, interactive `Editor` for tests, using the production
 * extension instances (schema, markdown tokenizers/serializers, attributes)
 * filtered down to a verified-safe-to-mount subset.
 *
 * @param extraExtensionNames Additional `.name`s (from the full
 *   `buildEditorExtensions()` output) to include beyond the base table/markdown
 *   set — e.g. a new extension under test, by its registered name.
 * @param options Optional extras; see {@link BuildPanelsTestEditorOptions}.
 */
export function buildPanelsTestEditor(
  extraExtensionNames: readonly string[] = [],
  options: BuildPanelsTestEditorOptions = {},
): Editor {
  const allow = new Set([...BASE_EXTENSION_NAMES, ...extraExtensionNames]);
  const full = buildEditorExtensions(testExtensionContext());
  const extensions = full.filter((extension: { name?: string }) =>
    allow.has(extension?.name ?? ""),
  );
  return new Editor({
    element: options.element,
    extensions: extensions as never,
  });
}
