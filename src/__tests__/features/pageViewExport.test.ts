/**
 * @jest-environment node
 */
import JSZip from "jszip";
import {
  buildExportHTML,
  getDocxDocumentOptions,
  getPdfStyles,
} from "../../features/exportStyles";
import {
  PAGE_BREAK_HTML,
  renderPageViewExportHtml,
  splitPageViewPages,
} from "../../features/pageViewExport";
import { walkPmJson } from "../../features/documentSerializer/walker";
import { createHtmlRenderer } from "../../features/documentSerializer/renderers/htmlRenderer";
import type {
  ProseMirrorJSON,
  WalkContext,
} from "../../features/documentSerializer/types";

const p = (text: string): ProseMirrorJSON => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});
const hr: ProseMirrorJSON = { type: "horizontalRule" };
const brk = p("\\newpage");
const doc = (...content: ProseMirrorJSON[]): ProseMirrorJSON => ({
  type: "doc",
  content,
});
const context = (): WalkContext => ({
  assets: new Map(),
  localImages: new Map(),
});
const render = (input: ProseMirrorJSON): string =>
  renderPageViewExportHtml(input, createHtmlRenderer(), context());

async function docxBuffer(html: string, pageView: boolean): Promise<Buffer> {
  const fullHtml = buildExportHTML(html, "light", "docx");
  const options = getDocxDocumentOptions("Page view fixture", pageView);
  const mod = await import("@turbodocx/html-to-docx");
  const HTMLtoDOCX = (mod.default ?? mod) as (
    html: string,
    header: null,
    options: object,
  ) => Promise<Buffer | ArrayBuffer>;
  const result = await HTMLtoDOCX(fullHtml, null, options);
  return result instanceof Buffer ? result : Buffer.from(result as ArrayBuffer);
}

describe("page view export splitting", () => {
  it("two \\newpage breaks make three pages", () => {
    const pages = splitPageViewPages(
      doc(p("One"), brk, p("Two"), brk, p("Three")),
    );
    expect(pages).toHaveLength(3);
    expect(pages[0]).toEqual([p("One")]);
    expect(pages[1]).toEqual([p("Two")]);
    expect(pages[2]).toEqual([p("Three")]);
  });

  it("collapses leading, trailing and consecutive breaks (no blank pages)", () => {
    const pages = splitPageViewPages(
      doc(brk, p("One"), brk, brk, p("Two"), brk, p("Three"), brk),
    );
    expect(pages.map((page) => page[0])).toEqual([
      p("One"),
      p("Two"),
      p("Three"),
    ]);
  });

  it("keeps a break-free document byte-identical to the plain renderer", () => {
    const input = doc(p("One"), p("Two"));
    expect(render(input)).toBe(
      walkPmJson(input, createHtmlRenderer(), context()),
    );
  });

  it("renders top-level breaks as page breaks; rules stay rules", () => {
    const html = render(
      doc(
        p("One"),
        hr,
        brk,
        {
          type: "blockquote",
          content: [p("Quote"), { type: "horizontalRule" }],
        },
        brk,
        p("Three"),
      ),
    );
    expect(html.split(PAGE_BREAK_HTML)).toHaveLength(3);
    expect(html).toContain("<blockquote><p>Quote</p><hr></blockquote>");
    // The top-level rule and the nested rule both survive as rules.
    expect(html.match(/<hr>/g)).toHaveLength(2);
    expect(html).not.toContain("\\newpage");
  });

  it("a marked or longer paragraph mentioning the token is not a break", () => {
    const html = render(
      doc(p("One"), p("See \\newpage in the manual"), p("Two")),
    );
    expect(html).not.toContain(PAGE_BREAK_HTML);
    expect(html).toContain("\\newpage");
    const marked = render(
      doc(p("One"), {
        type: "paragraph",
        content: [
          { type: "text", text: "\\newpage", marks: [{ type: "bold" }] },
        ],
      }),
    );
    expect(marked).not.toContain(PAGE_BREAK_HTML);
    expect(marked).toContain("\\newpage");
  });

  it("a break-only document exports no literal token", () => {
    expect(render(doc(brk))).toBe("");
    expect(render(doc(brk, brk))).toBe("");
  });
});

describe("page view export styles and options", () => {
  it("always carries PDF page-break CSS for authored breaks", () => {
    expect(buildExportHTML("<p>x</p>", "light", "pdf")).toContain(
      ".page-break { break-after: page; page-break-after: always; }",
    );
    expect(getPdfStyles("light")).toContain(".page-break {");
  });

  it("enables Word footer page numbers only when page view is on", () => {
    expect(
      (getDocxDocumentOptions("Doc", true) as Record<string, unknown>).footer,
    ).toBe(true);
    expect(
      (getDocxDocumentOptions("Doc", true) as Record<string, unknown>)
        .pageNumber,
    ).toBe(true);
    expect(
      (getDocxDocumentOptions("Doc") as Record<string, unknown>).footer,
    ).toBe(false);
    expect(
      (getDocxDocumentOptions("Doc") as Record<string, unknown>).pageNumber,
    ).toBe(false);
  });
});

describe("page view Word export OOXML", () => {
  const xml = async (buffer: Buffer, path: string): Promise<string> => {
    const zip = await JSZip.loadAsync(buffer);
    const file = zip.file(path);
    if (!file) throw new Error(`${path} missing`);
    return file.async("string");
  };

  it("writes three pages with footer page numbers and no blank pages", async () => {
    const threePages = render(
      doc(brk, p("One"), brk, brk, p("Two"), brk, p("Three"), brk),
    );
    const buffer = await docxBuffer(threePages, true);
    const documentXml = await xml(buffer, "word/document.xml");
    expect(documentXml.match(/<w:br w:type="page"\/>/g)).toHaveLength(2);
    expect(documentXml).toContain("One");
    expect(documentXml).toContain("Two");
    expect(documentXml).toContain("Three");
    expect(documentXml).not.toContain("\\newpage");
    const footer = await xml(buffer, "word/footer1.xml");
    expect(footer).toContain('instr="PAGE"');
  });

  it("page-view-off still breaks at the token, without footers", async () => {
    const plain = render(doc(p("One"), brk, p("Two")));
    const buffer = await docxBuffer(plain, false);
    const documentXml = await xml(buffer, "word/document.xml");
    expect(documentXml.match(/<w:br w:type="page"\/>/g)).toHaveLength(1);
    expect(documentXml).not.toContain("\\newpage");
    const zip = await JSZip.loadAsync(buffer);
    expect(Object.keys(zip.files).some((name) => name.includes("footer"))).toBe(
      false,
    );
  });
});
