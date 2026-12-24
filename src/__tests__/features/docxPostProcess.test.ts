/**
 * @jest-environment node
 */

import fs from "fs";
import path from "path";
import JSZip from "jszip";
import {
  buildExportHTML,
  getDocxDocumentOptions,
  buildColorPalette,
} from "../../features/exportStyles";
import { postProcessDocx } from "../../features/docxPostProcess";

async function buildDocx(contentHtml: string): Promise<JSZip> {
  const mod = await import("@turbodocx/html-to-docx");
  const HTMLtoDOCX = (mod.default ?? mod) as (
    html: string,
    header: null,
    options: object,
  ) => Promise<Buffer | ArrayBuffer>;
  const raw = await HTMLtoDOCX(
    buildExportHTML(contentHtml, "light", "docx"),
    null,
    getDocxDocumentOptions("t"),
  );
  const buf = raw instanceof Buffer ? raw : Buffer.from(raw as ArrayBuffer);
  return JSZip.loadAsync(await postProcessDocx(buf));
}

const read = (zip: JSZip, p: string) => zip.file(p)!.async("string");

describe("DOCX post-processing: heading theme color", () => {
  it("export palette heading blue matches the light --color-accent token", () => {
    const shared = path.join(__dirname, "../../webview/shared");
    const primitives = fs.readFileSync(
      path.join(shared, "tokens/primitives.css"),
      "utf8",
    );
    const light = fs.readFileSync(
      path.join(shared, "themes/flow-light.css"),
      "utf8",
    );
    const accent = /--color-accent:\s*var\((--[\w-]+)\)/.exec(light)?.[1];
    expect(accent).toBeDefined();
    const m = new RegExp(`${accent}:\\s*(#[0-9a-fA-F]{6})`).exec(primitives);
    expect(m?.[1].toUpperCase()).toBe(
      buildColorPalette("light").headingBlue.toUpperCase(),
    );
  });

  it("Heading1-3 styles carry the accent as a theme color with hex fallback", async () => {
    const styles = await read(await buildDocx("<h1>A</h1>"), "word/styles.xml");
    for (const id of ["Heading1", "Heading2", "Heading3"]) {
      const style = new RegExp(
        `<w:style\\b[^>]*w:styleId="${id}"[\\s\\S]*?</w:style>`,
      ).exec(styles)![0];
      expect(style).toContain(
        '<w:color w:val="155DFF" w:themeColor="accent1"/>',
      );
      expect(style.indexOf("<w:color")).toBeLessThan(style.indexOf("<w:sz "));
    }
  });

  it("Heading4-6 are not colored", async () => {
    const styles = await read(await buildDocx("<h4>A</h4>"), "word/styles.xml");
    const style = /<w:style\b[^>]*w:styleId="Heading4"[\s\S]*?<\/w:style>/.exec(
      styles,
    )![0];
    expect(style).not.toContain("<w:color");
  });

  it("theme accent1 is the editor accent", async () => {
    const theme = await read(
      await buildDocx("<p>x</p>"),
      "word/theme/theme1.xml",
    );
    expect(theme).toMatch(/<a:accent1>\s*<a:srgbClr val="155DFF"\/>/);
  });
});

describe("DOCX post-processing: no unintended justification", () => {
  it.each([
    ["blockquote", "<blockquote><p>quote text</p></blockquote>"],
    [
      "nested blockquote",
      "<blockquote><blockquote><p>n</p></blockquote></blockquote>",
    ],
    [
      "blockquote in list",
      "<ul><li><blockquote><p>q</p></blockquote></li></ul>",
    ],
  ])("%s is not justified", async (_n, html) => {
    const xml = await read(await buildDocx(html), "word/document.xml");
    expect(xml).not.toContain('w:val="both"');
  });
});

describe("DOCX export: blockquote structure", () => {
  const paragraphs = (xml: string) =>
    (xml.match(/<w:p>[\s\S]*?<\/w:p>/g) ?? []).filter((p) =>
      /<w:t[^>]*>[^<]+<\/w:t>/.test(p),
    );

  it("keeps each quoted paragraph as its own paragraph", async () => {
    const xml = await read(
      await buildDocx(
        "<blockquote><p>one</p><p>two <strong>b</strong></p></blockquote>",
      ),
      "word/document.xml",
    );
    const ps = paragraphs(xml);
    expect(ps).toHaveLength(2);
    expect(ps[0]).toContain("one");
    expect(ps[1]).toContain("two");
  });

  it("indents nested quotes further than their parent", async () => {
    const xml = await read(
      await buildDocx(
        "<blockquote><p>outer</p><blockquote><p>inner</p></blockquote></blockquote>",
      ),
      "word/document.xml",
    );
    const left = (p: string) =>
      Number(/w:ind[^>]*w:left="(\d+)"/.exec(p)?.[1] ?? 0);
    const [outer, inner] = paragraphs(xml);
    expect(left(inner)).toBeGreaterThan(left(outer));
    expect(left(outer)).toBeGreaterThan(0);
  });

  it("leaves paragraphs outside blockquotes untouched", async () => {
    const xml = await read(
      await buildDocx("<blockquote><p>q</p></blockquote><p>plain</p>"),
      "word/document.xml",
    );
    const plain = paragraphs(xml).find((p) => p.includes("plain"))!;
    expect(plain).not.toMatch(/w:ind[^>]*w:left="[1-9]/);
  });
});
