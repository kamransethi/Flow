/** @jest-environment jsdom */

/**
 * Task 1 of the panels-table rebuild: the `table` node gains a
 * `displayMode: "table" | "panels"` attribute, defaulting to `"table"` and
 * rendering `data-display-mode="panels"` only when non-default.
 *
 * Mounting a real `Editor` against `buildEditorExtensions()` in jsdom is not
 * viable — several extensions are module-mocked in jest and contribute no
 * usable ProseMirror plugin (see productionSchemaMarkdownFidelity.test.ts).
 * This test follows that same file's established pattern instead: build the
 * production *schema* via `buildEditorExtensions` + `getSchema`, construct a
 * `table` node directly, and serialize it with `DOMSerializer` to inspect the
 * resulting HTML attributes.
 */

import { getSchema } from "@tiptap/core";
import { DOMSerializer, type Schema } from "@tiptap/pm/model";
import { buildEditorExtensions } from "../../../webview/core/editorExtensions";
import { createEditorState } from "../../../webview/core/editorState";

/** Build the production schema without mounting an editor. */
function buildProductionSchema(): Schema {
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
  }).filter((extension: { config?: unknown }) => extension?.config);

  return getSchema(extensions as never) as unknown as Schema;
}

/** Build a minimal one-cell `table` node with the given attrs and serialize it to HTML. */
function renderTableHTML(schema: Schema, attrs: Record<string, unknown>) {
  const row = schema.nodes.tableRow.create(null, [
    schema.nodes.tableCell.create(null, schema.nodes.paragraph.create()),
  ]);
  const table = schema.nodes.table.create(attrs, [row]);
  const serializer = DOMSerializer.fromSchema(schema);
  const dom = serializer.serializeNode(table) as unknown as HTMLElement;
  return dom.outerHTML;
}

describe("table displayMode attribute", () => {
  it("defaults to 'table' and renders no data-display-mode attribute", () => {
    const schema = buildProductionSchema();
    const html = renderTableHTML(schema, {});
    expect(html).not.toContain("data-display-mode");
  });

  it("renders data-display-mode='panels' when set", () => {
    const schema = buildProductionSchema();
    const html = renderTableHTML(schema, { displayMode: "panels" });
    expect(html).toContain('data-display-mode="panels"');
  });
});
