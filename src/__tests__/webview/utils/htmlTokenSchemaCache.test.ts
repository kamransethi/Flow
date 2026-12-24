/** @jest-environment jsdom */

/**
 * TipTap's `MarkdownManager.parseHTMLToken` calls `generateJSON`, which
 * rebuilds the whole ProseMirror schema for every inline HTML token (each
 * `<br>` in a table cell). On a large requirements doc that was 12 s of the
 * open at 4x CPU throttle. The patch reuses one schema per manager; parsing
 * must stay byte-identical.
 */

import { generateJSON, type JSONContent } from "@tiptap/core";
import { productionMarkdownPipeline } from "../../helpers/productionSchema";
import {
  cachedHtmlTokenSchema,
  hasCachedHtmlTokenSchema,
} from "../../../webview/utils/htmlTokenSchemaCache";

type HtmlToken = { type: "html"; raw: string; text?: string; block?: boolean };
type ManagerLike = {
  baseExtensions: never;
  parseHTMLToken(token: HtmlToken): JSONContent | JSONContent[] | null;
  toInlineContent(content: JSONContent[]): JSONContent[];
};

const SAMPLES = [
  "<br>",
  "<br/>",
  '<span style="color: red">red</span>',
  "<u>under</u>",
  "<mark>hi</mark>",
  "<em>a</em> and <strong>b</strong>",
  "<sup>2</sup>",
];

describe("HTML token schema cache", () => {
  const { markdown } = productionMarkdownPipeline();
  const manager = markdown as unknown as ManagerLike;

  it.each(SAMPLES)("inline %s parses exactly as generateJSON does", (raw) => {
    const reference = generateJSON(raw, manager.baseExtensions);
    const expectedInline = manager.toInlineContent(reference.content ?? []);
    const actual = manager.parseHTMLToken({ type: "html", raw, block: false });
    expect(actual).toEqual(expectedInline.length ? expectedInline : null);
  });

  it("block HTML parses exactly as generateJSON does", () => {
    const raw = "<div><p>one</p><p>two</p></div>";
    const reference = generateJSON(raw, manager.baseExtensions);
    expect(manager.parseHTMLToken({ type: "html", raw, block: true })).toEqual(
      reference.content,
    );
  });

  it("builds the schema once per manager", () => {
    const first = cachedHtmlTokenSchema(markdown);
    manager.parseHTMLToken({ type: "html", raw: "<br>", block: false });
    expect(cachedHtmlTokenSchema(markdown)).toBe(first);
    const other = productionMarkdownPipeline().markdown;
    expect(cachedHtmlTokenSchema(other)).not.toBe(first);
  });

  it("the production pipeline parses table HTML through the cached schema", () => {
    // A fresh manager: only the patched parseHTMLToken fills the cache.
    const fresh = productionMarkdownPipeline().markdown;
    const htmlSpy = jest.spyOn(
      fresh as unknown as ManagerLike,
      "parseHTMLToken",
    );
    const rows = Array.from(
      { length: 50 },
      (_, i) => `| r${i} | a<br/>b<br>c | <span style="color: red">d</span> |`,
    );
    const md = ["| A | B | C |", "|---|---|---|", ...rows].join("\n");
    const doc = fresh.parse(md);
    expect(JSON.stringify(doc)).toContain('"hardBreak"');
    expect(htmlSpy).toHaveBeenCalled();
    expect(hasCachedHtmlTokenSchema(fresh)).toBe(true);
  });
});
