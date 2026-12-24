/** @jest-environment jsdom */

/**
 * Spec 135 / ADR 0005: character references in the source are decoded in the
 * editor document (with a `characterReference` mark carrying the source
 * form), so the exports, which build from that document, print the
 * character, not the reference text.
 *
 * - HTML / PDF / DOCX: the host walks the PM JSON (`collectDocumentPayload`
 *   sends `editor.getJSON()`) through `createHtmlRenderer`.
 * - Copy as HTML and the DOCX fallback: `DOMSerializer` over the schema
 *   (`editor.getHTML()`, `docSerializer.ts`).
 */

import { DOMSerializer } from "@tiptap/pm/model";
import { createHtmlRenderer } from "../../features/documentSerializer/renderers/htmlRenderer";
import { walkPmJson } from "../../features/documentSerializer/walker";
import type { ProseMirrorJSON } from "../../features/documentSerializer/types";
import { productionMarkdownPipeline } from "../helpers/productionSchema";

const SOURCE = "Use &lt;T&gt; at AT&amp;T &copy; &#169;";

function parse() {
  const pipeline = productionMarkdownPipeline();
  return { ...pipeline, json: pipeline.markdown.parse(SOURCE) };
}

describe("character references in exports", () => {
  it("HTML export (PDF/DOCX path) escapes the decoded characters once", async () => {
    const { json } = parse();
    const html = await walkPmJson(
      json as ProseMirrorJSON,
      createHtmlRenderer(),
      {
        assets: new Map(),
        localImages: new Map(),
      },
    );
    expect(html).toBe("<p>Use &lt;T&gt; at AT&amp;T © ©</p>");
    expect(html).not.toContain("&amp;lt;");
    expect(html).not.toContain("&amp;amp;");
  });

  it("editor HTML (copy as HTML) shows the characters, not the references", () => {
    const { json, schema } = parse();
    const doc = schema.nodeFromJSON(json);
    const host = document.createElement("div");
    host.appendChild(
      DOMSerializer.fromSchema(schema).serializeFragment(doc.content, {
        document,
      }),
    );
    expect(host.textContent).toBe("Use <T> at AT&T © ©");
  });
});
