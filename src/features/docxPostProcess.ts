/**
 * Post-processing for DOCX buffers produced by @turbodocx/html-to-docx.
 *
 * The library ignores CSS `color` on headings and its `heading` options have
 * no color field, and it hardcodes `w:jc="both"` on blockquotes. Both are
 * fixed here by editing the generated OOXML.
 *
 * @module docxPostProcess
 */

import JSZip from "jszip";
import { buildColorPalette } from "./exportStyles";

const HEADING_COLOR_STYLES = ["Heading1", "Heading2", "Heading3"];

function hexNoHash(hex: string): string {
  return hex.replace(/^#/, "").toUpperCase();
}

/**
 * Add the accent color to Heading1-3 in styles.xml. `w:themeColor="accent1"`
 * makes Word follow the document theme (set in theme1.xml); `w:val` is the
 * fallback for readers that ignore theme colors.
 */
export function applyHeadingColorToStyles(
  stylesXml: string,
  accentHex: string,
): string {
  const colorEl = `<w:color w:val="${hexNoHash(accentHex)}" w:themeColor="accent1"/>`;
  let out = stylesXml;
  for (const id of HEADING_COLOR_STYLES) {
    const styleRe = new RegExp(
      `<w:style\\b[^>]*w:styleId="${id}"[\\s\\S]*?</w:style>`,
    );
    out = out.replace(styleRe, (style) => {
      const withoutColor = style.replace(/<w:color\b[^>]*\/>/, "");
      if (/<w:rPr>[\s\S]*?<w:sz\b/.test(withoutColor)) {
        return withoutColor.replace(
          /(<w:rPr>[\s\S]*?)(<w:sz\b)/,
          `$1${colorEl}$2`,
        );
      }
      if (/<\/w:rPr>/.test(withoutColor)) {
        return withoutColor.replace(/<\/w:rPr>/, `${colorEl}</w:rPr>`);
      }
      return withoutColor.replace(
        /<\/w:style>/,
        `<w:rPr>${colorEl}</w:rPr></w:style>`,
      );
    });
  }
  return out;
}

/** Point the Word theme's accent1 at the editor accent color. */
export function applyAccentToTheme(
  themeXml: string,
  accentHex: string,
): string {
  return themeXml.replace(
    /(<a:accent1>\s*)<a:srgbClr\b[^>]*\/>/,
    `$1<a:srgbClr val="${hexNoHash(accentHex)}"/>`,
  );
}

/** Markdown has no justified text; undo the library's blockquote `jc=both`. */
export function leftAlignJustified(documentXml: string): string {
  return documentXml.replace(
    /<w:jc w:val="both"\s*\/>/g,
    '<w:jc w:val="left"/>',
  );
}

async function patchEntry(
  zip: JSZip,
  path: string,
  patch: (xml: string) => string,
): Promise<void> {
  const file = zip.file(path);
  if (!file) return;
  zip.file(path, patch(await file.async("string")));
}

/** Apply heading theme color and left alignment to a generated DOCX. */
export async function postProcessDocx(
  buffer: Buffer,
  accentHex: string = buildColorPalette("light").headingBlue,
): Promise<Buffer> {
  const zip = await JSZip.loadAsync(buffer);
  await patchEntry(zip, "word/styles.xml", (x) =>
    applyHeadingColorToStyles(x, accentHex),
  );
  await patchEntry(zip, "word/theme/theme1.xml", (x) =>
    applyAccentToTheme(x, accentHex),
  );
  await patchEntry(zip, "word/document.xml", leftAlignJustified);
  return zip.generateAsync({ type: "nodebuffer" });
}
