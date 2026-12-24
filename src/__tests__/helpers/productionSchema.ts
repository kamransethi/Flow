/**
 * The production editor schema + markdown pipeline, built headlessly (jsdom)
 * from `buildEditorExtensions` itself — never a reduced extension list, which
 * cannot reproduce the conflicts and gaps that only exist once every real
 * node and mark is present together.
 *
 * Mounting a real `Editor` in jsdom is not viable (several extensions are
 * module-mocked and produce no usable ProseMirror plugin), but the schema and
 * the markdown pipeline are exactly what parse/serialize tests depend on.
 */

import { getSchema, type AnyExtension } from "@tiptap/core";
import { MarkdownManager } from "@tiptap/markdown";
import { buildEditorExtensions } from "../../webview/core/editorExtensions";
import { createEditorState } from "../../webview/core/editorState";

export function productionMarkdownPipeline() {
  const state = createEditorState();
  state.ui.floatingFormattingBar = document.createElement("div");

  const extensions = buildEditorExtensions({
    state,
    scheduleTocPaneSelectionRefresh: () => {},
    // CodeBlockLowlight requires an instance; syntax highlighting is irrelevant
    // to schema shape, so a minimal stub keeps the real extension registered.
    lowlight: {
      listLanguages: () => [],
      registered: () => false,
      highlight: () => ({ type: "root", children: [] }),
      highlightAuto: () => ({ type: "root", children: [] }),
    } as never,
    // Drop any module-mocked extension stub that has no extension config;
    // it contributes nothing to the schema.
  }).filter((extension: { config?: unknown }) => extension?.config);

  // Reuse the production Markdown extension's own Marked instance and options:
  // its lexer is patched (blank-line normalisation, instance-scoped
  // tokenizers), so a fresh Marked here would parse differently from the app.
  const markdownOptions = (extensions as AnyExtension[]).find(
    (e) => e.name === "markdown",
  )?.options as
    | {
        marked?: unknown;
        markedOptions?: unknown;
        indentation?: { style?: "space" | "tab"; size?: number };
      }
    | undefined;

  return {
    extensions: extensions as AnyExtension[],
    schema: getSchema(extensions as never),
    markdown: new MarkdownManager({
      extensions: extensions as never,
      marked: markdownOptions?.marked as never,
      indentation: markdownOptions?.indentation,
      markedOptions: (markdownOptions?.markedOptions ?? {
        gfm: true,
        breaks: true,
      }) as never,
    }),
  };
}
