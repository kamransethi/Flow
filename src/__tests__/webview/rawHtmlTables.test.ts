/** @jest-environment jsdom */

/**
 * Raw HTML tables: kept verbatim when a file is opened (so class, colspan and
 * header-less tables survive a save), but parsed as editable tables on the
 * paste path, where turndown hands over web/Excel tables as raw HTML.
 */

import * as fs from "fs";
import * as path from "path";
import { Node as PMNode } from "@tiptap/pm/model";
import { productionMarkdownPipeline } from "../helpers/productionSchema";
import { withEditableHtmlTables } from "../../webview/utils/rawHtmlTables";

const { schema, markdown } = productionMarkdownPipeline();

const TABLE =
  '<table class="sq-table"><tr><td colspan="2">wide</td></tr><tr><td>a</td><td>b</td></tr></table>';

function nodeTypes(md: string): string[] {
  const doc = PMNode.fromJSON(schema, markdown.parse(md));
  const types: string[] = [];
  doc.descendants((n) => {
    types.push(n.type.name);
  });
  return types;
}

describe("raw HTML tables", () => {
  it("are kept verbatim on open, so a save writes them back unchanged", () => {
    const doc = PMNode.fromJSON(schema, markdown.parse(`${TABLE}\n\nAfter\n`));
    const saved = markdown.serialize(doc.toJSON() as never);
    expect(saved).toContain(TABLE);
    expect(nodeTypes(TABLE)).toContain("genericHtmlBlock");
  });

  it("become an editable table on the paste path", () => {
    const types = withEditableHtmlTables(() => nodeTypes(TABLE));
    expect(types).toContain("table");
    expect(types).not.toContain("genericHtmlBlock");
  });

  it("are restored to verbatim after the paste path, even if it throws", () => {
    expect(() =>
      withEditableHtmlTables(() => {
        throw new Error("boom");
      }),
    ).toThrow("boom");
    expect(nodeTypes(TABLE)).toContain("genericHtmlBlock");
  });

  it("paste inserts through withEditableHtmlTables", () => {
    // pasteHandler.ts is the only paste path that inserts markdown.
    const src = fs.readFileSync(
      path.resolve(__dirname, "../../webview/utils/pasteHandler.ts"),
      "utf8",
    );
    expect(src).toMatch(
      /withEditableHtmlTables\(\(\) =>\s*editor\.commands\.insertContent/,
    );
  });
});
