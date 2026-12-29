/**
 * HTML / CSS generation for PDF and DOCX export.
 *
 * @module exportStyles
 */

import { EXPORT_PALETTES, type ExportPalette } from "./exportPalette";

export type ColorPalette = ExportPalette;

/**
 * Returns the canonical light/dark color palette used for HTML export,
 * generated from the Flow theme token CSS (see scripts/generate-export-palette.js).
 */
export function buildColorPalette(
  theme: "light" | "dark" = "light",
): ColorPalette {
  return EXPORT_PALETTES[theme === "dark" ? "dark" : "light"];
}

const ALERT_ICONS: Record<string, string> = {
  NOTE: "ℹ",
  TIP: "💡",
  IMPORTANT: "📢",
  WARNING: "⚠",
  CAUTION: "🛑",
};

/**
 * Inject alert header HTML into blockquotes that carry a data-alert-type attribute.
 *
 * TipTap's githubAlert extension builds the header (icon + label) via NodeView,
 * which is editor-only DOM — it is never included in editor.getHTML(). This
 * function patches the serialized HTML so alerts export with their type label.
 */
function injectAlertHeaders(html: string): string {
  return html.replace(
    /(<blockquote[^>]*\sdata-alert-type="([A-Z]+)"[^>]*>)/gi,
    (_, openTag: string, alertType: string) => {
      const type = alertType.toUpperCase();
      const icon = ALERT_ICONS[type] ?? "";
      // Use <p> so DOCX converters treat the header as its own paragraph,
      // which puts the body content on a separate line (not inline).
      // The &nbsp; between icon and label adds the space visible in DOCX output.
      const header =
        `<p class="github-alert-header">` +
        `<span class="github-alert-icon" aria-hidden="true">${icon}</span>` +
        `&nbsp;<strong class="github-alert-label">${type}</strong>` +
        `</p>`;
      return `${openTag}${header}`;
    },
  );
}

/**
 * Rewrite GitHub Alert blockquotes into flat <p> sequences for DOCX output.
 *
 * @turbodocx/html-to-docx collapses every child element inside a <blockquote>
 * into a single OOXML paragraph, so the header and body text run together on
 * one line even when each is wrapped in its own <p>. Additionally, the
 * <blockquote> element picks up Word's default "justified" (jc=both) alignment
 * because the CSS text-align:left rule is not applied by the converter.
 *
 * Fix: for DOCX only, replace each alert blockquote with:
 *   1. A header <p> (icon + label) with inline text-align:left.
 *   2. Each body child <p> promoted to a top-level <p> with inline text-align:left.
 *
 * This runs after injectAlertHeaders (which already inserted the header <p>),
 * so the blockquote at this point looks like:
 *   <blockquote ... data-alert-type="NOTE">
 *     <p class="github-alert-header">…icon… NOTE</p>
 *     <p>Body text.</p>
 *   </blockquote>
 */
function patchDocxAlerts(html: string): string {
  // Match the entire blockquote including its children (non-greedy, dotall via [\s\S])
  return html.replace(
    /<blockquote([^>]*\sdata-alert-type="([A-Z]+)"[^>]*)>([\s\S]*?)<\/blockquote>/gi,
    (_match: string, _attrs: string, _type: string, inner: string) => {
      // Promote each <p> child to a top-level paragraph with left alignment.
      // Any child that is NOT wrapped in <p>…</p> is wrapped here.
      const leftStyle = ' style="text-align:left;margin:0 0 4pt 12pt;"';
      // Replace every <p …> with <p leftStyle> and strip the blockquote wrapper.
      const patched = inner.replace(
        /<p(\b[^>]*)>/gi,
        (_: string, existingAttrs: string) => {
          // Merge inline style if one already exists; otherwise inject ours.
          if (/\bstyle\s*=/i.test(existingAttrs)) {
            return `<p${existingAttrs.replace(/\bstyle\s*=\s*"([^"]*)"/i, `style="text-align:left;$1"`)} >`;
          }
          return `<p${existingAttrs}${leftStyle}>`;
        },
      );
      return patched;
    },
  );
}

/**
 * Unwrap plain (non-alert) blockquotes into indented top-level paragraphs.
 *
 * @turbodocx/html-to-docx merges every child of a <blockquote> into one OOXML
 * paragraph, so multi-paragraph quotes run together and lists inside quotes
 * lose their structure. Each <p> at blockquote depth N becomes a top-level
 * <p> indented 12pt per level, with muted text color. Runs after
 * patchDocxAlerts, which has already unwrapped alert blockquotes.
 */
function patchDocxBlockquotes(html: string): string {
  let depth = 0;
  return html.replace(
    /<blockquote\b[^>]*>|<\/blockquote>|<p\b([^>]*)>/gi,
    (tag: string, pAttrs?: string) => {
      if (/^<blockquote/i.test(tag)) {
        depth++;
        return "";
      }
      if (/^<\/blockquote/i.test(tag)) {
        depth = Math.max(0, depth - 1);
        return "";
      }
      if (depth === 0) return tag;
      const style = `text-align:left;margin:0 0 4pt ${12 * depth}pt;color:#656d76;`;
      const attrs = pAttrs ?? "";
      return /\bstyle\s*=/i.test(attrs)
        ? `<p${attrs.replace(/\bstyle\s*=\s*"([^"]*)"/i, `style="${style}$1"`)}>`
        : `<p${attrs} style="${style}">`;
    },
  );
}

/**
 * Force all <table> elements to left-align in DOCX output.
 *
 * @turbodocx/html-to-docx reads the HTML `align` attribute on <table> and
 * defaults to "center" when absent. Cell widths come from inline CSS
 * style="width: Xpx" (injected by captureTableColumnWidths in the webview)
 * and are converted to twips directly — no table-level width is needed.
 */
function patchDocxTables(html: string): string {
  return html.replace(/<table(\b[^>]*)>/gi, (_, attrs: string) => {
    if (/\balign\s*=/i.test(attrs)) return `<table${attrs}>`;
    return `<table${attrs} align="left">`;
  });
}

/**
 * Convert raw newlines inside <pre> blocks to explicit <br> tags for DOCX output.
 *
 * @turbodocx/html-to-docx builds a <pre> element as a single paragraph of
 * text runs — it does not turn literal "\n" characters into line breaks the
 * way a browser does via `white-space: pre` CSS. Without this, multi-line
 * code blocks (e.g. fenced ``` trees, diffs) collapse onto one line in the
 * exported .docx even though they render correctly in the PDF path.
 */
function patchDocxCodeBlocks(html: string): string {
  return html.replace(/<pre\b[^>]*>[\s\S]*?<\/pre>/gi, (block) =>
    block.replace(/\n/g, "<br>"),
  );
}

/**
 * Build a complete HTML document for export.
 * - "pdf"  → full modern CSS (Chrome renders it faithfully)
 * - "docx" → simplified Word-compatible CSS; DocumentOptions handle typography
 *
 * I5 fix (final whole-branch review): this used to run a
 * `injectPanelsTableIcons` pass here that replaced a panels-mode cell's
 * leading `:iconname:` shortcode with `<i class="codicon codicon-${name}">`
 * — the codicon-rendering decoration that normally hides this raw text and
 * shows a glyph (src/webview/extensions/panelsCellDecorations.ts) is
 * editor-only and never serializes into exported HTML. That substitution was
 * worse than doing nothing: this file has NO `@font-face`/font-loading for
 * the codicon font anywhere (confirmed by grep — zero hits), and no other
 * export-facing feature here embeds a VS Code icon font either —
 * `injectAlertHeaders` above uses plain Unicode characters (`ALERT_ICONS`)
 * for exactly this reason. So the codicon `<i>` rendered as an empty,
 * invisible element in real PDF/DOCX output — worse than the OLD
 * (now-deleted) pre-rebuild implementation, which deliberately dropped
 * codicon-named icons from export, at least preserving the shortcode as
 * visible text. No working font-embedding mechanism exists elsewhere in this
 * codebase's export infrastructure to wire in, and building one is out of
 * scope for this fix wave — so the shortcode substitution step was removed
 * entirely; the raw `:iconname:` text now stays visible in exported output,
 * matching the old implementation's documented reasoning.
 *
 * Spec 121 FR-022: in the real export path a panel icon never reaches this
 * function at all — it lives in the cell's `panelIcon` attr (both the
 * `:check:` and `:icon[set:name]:` forms), which the PM-JSON export walker
 * ignores, so exported panels carry neither a glyph nor the shortcode.
 */
export function buildExportHTML(
  contentHtml: string,
  theme: string,
  format: "pdf" | "docx",
  pageView = false,
): string {
  const styles =
    format === "docx" ? getDocxStyles(theme) : getPdfStyles(theme, pageView);
  const withAlerts = injectAlertHeaders(contentHtml);
  const patchedHtml =
    format === "docx"
      ? patchDocxCodeBlocks(
          patchDocxTables(patchDocxBlockquotes(patchDocxAlerts(withAlerts))),
        )
      : withAlerts;

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <style>${styles}</style>
</head>
<body>
  <div class="content">
    ${patchedHtml}
  </div>
</body>
</html>`;
}

// ── PDF ───────────────────────────────────────────────────────────────────────

/**
 * Compact CSS for Chrome-headless PDF export, using the Flow theme palette.
 */
export function getPdfStyles(theme: string, pageView = false): string {
  const palette = buildColorPalette(theme === "dark" ? "dark" : "light");
  const text = palette.textPrimary;
  const bg = palette.bg;
  const muted = palette.textMuted;
  const border = palette.border;
  const headingBlue = palette.headingBlue;
  const surfaceHead = palette.surfaceHead;
  const surfaceAlt = palette.surfaceAlt;
  const surfaceCode = palette.surfaceCode;
  const link = palette.link;

  return `
    *, *::before, *::after { margin: 0; padding: 0; box-sizing: border-box; }

    body {
      font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto,
                   'Helvetica Neue', Arial, sans-serif;
      font-size: 10.5pt;
      line-height: 1.45;
      color: ${text};
      background: ${bg};
      text-align: left;
    }

    .content {
      max-width: 680px;
      margin: 0 auto;
      padding: 22px 28px;
    }

    h1, h2, h3, h4, h5, h6 {
      font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, sans-serif;
      font-weight: 600;
      line-height: 1.25;
      margin-top: 1em;
      margin-bottom: 0.25em;
    }
    h1, h2, h3 { color: ${headingBlue}; }
    h4, h5, h6 { color: ${text}; }
    h1 {
      font-size: 1.6em;
      margin-top: 0;
      padding-bottom: 0.2em;
      border-bottom: 1px solid ${border};
    }
    h2 {
      font-size: 1.3em;
      padding-bottom: 0.15em;
      border-bottom: 1px solid ${border};
    }
    h3 { font-size: 1.1em; }
    h4 { font-size: 1.0em; }
    h5 { font-size: 0.9em; }
    h6 { font-size: 0.85em; color: ${muted}; }

    p { margin-bottom: 0.5em; }

    code {
      font-family: 'Cascadia Code', 'JetBrains Mono', 'Fira Code', Menlo,
                   Monaco, Consolas, 'Courier New', monospace;
      font-size: 0.875em;
      background: ${surfaceCode};
      padding: 0.1em 0.35em;
      border-radius: 3px;
    }

    pre {
      background: ${surfaceCode};
      border: 1px solid ${border};
      border-radius: 4px;
      padding: 8px 10px;
      overflow-x: auto;
      margin-bottom: 0.6em;
    }
    pre code { background: none; padding: 0; font-size: 0.85em; border-radius: 0; }

    blockquote {
      border-left: 3px solid ${border};
      padding: 0.15em 0.75em;
      margin: 0.5em 0;
      color: ${muted};
    }

    .html-comment-export {
      font-family: 'Cascadia Code', Consolas, 'Courier New', monospace;
      font-size: 0.88em;
      font-style: italic;
      color: #6A9955;
      white-space: pre-wrap;
    }

    table {
      border-collapse: collapse;
      width: auto;
      margin: 0.6em 0;
      font-size: 0.9em;
    }
    th {
      background: ${surfaceHead};
      font-weight: 600;
      text-align: left;
      padding: 4px 8px;
      border: 1px solid ${border};
    }
    td {
      padding: 4px 8px;
      border: 1px solid ${border};
      vertical-align: top;
    }
    tr:nth-child(even) td { background: ${surfaceAlt}; }

    ul, ol { margin-left: 1.4em; margin-bottom: 0.4em; }
    li { margin-bottom: 0.15em; }
    li p { margin-bottom: 0.1em; }

    img, .mermaid-export-image {
      max-width: 100%;
      height: auto;
      margin: 0.5em 0;
      display: block;
    }

    a { color: ${link}; text-decoration: none; }
    a:hover { text-decoration: underline; }

    hr { border: none; border-top: 1px solid ${border}; margin: 0.8em 0; }
    s, del { text-decoration: line-through; color: ${muted}; }
    strong { font-weight: 600; }

    mark, .highlight {
      background-color: #ffeb3b;
      color: #1a1a1a;
      padding: 0.1em 0.2em;
      border-radius: 2px;
    }

    .github-alert {
      border-left: 4px solid ${border};
      padding: 10px 16px;
      margin: 0.6em 0;
      border-radius: 4px;
      page-break-inside: avoid;
    }
    .github-alert-header {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-bottom: 6px;
      font-size: 0.875em;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .github-alert-icon { font-size: 1.1em; }

    .github-alert-note { border-left-color: ${palette.alertColors.NOTE.color}; background-color: ${palette.alertColors.NOTE.bgPdfRgba}; }
    .github-alert-note .github-alert-header { color: ${palette.alertColors.NOTE.color}; }
    .github-alert-tip { border-left-color: ${palette.alertColors.TIP.color}; background-color: ${palette.alertColors.TIP.bgPdfRgba}; }
    .github-alert-tip .github-alert-header { color: ${palette.alertColors.TIP.color}; }
    .github-alert-important { border-left-color: ${palette.alertColors.IMPORTANT.color}; background-color: ${palette.alertColors.IMPORTANT.bgPdfRgba}; }
    .github-alert-important .github-alert-header { color: ${palette.alertColors.IMPORTANT.color}; }
    .github-alert-warning { border-left-color: ${palette.alertColors.WARNING.color}; background-color: ${palette.alertColors.WARNING.bgPdfRgba}; }
    .github-alert-warning .github-alert-header { color: ${palette.alertColors.WARNING.color}; }
    .github-alert-caution { border-left-color: ${palette.alertColors.CAUTION.color}; background-color: ${palette.alertColors.CAUTION.bgPdfRgba}; }
    .github-alert-caution .github-alert-header { color: ${palette.alertColors.CAUTION.color}; }

    @media print {
      body { font-size: 10pt; }
      .content { max-width: none; padding: 0; }
      h1, h2, h3 { page-break-after: avoid; }
      pre, table, img { page-break-inside: avoid; }
    }${pageView ? "\n    .page-break { break-after: page; page-break-after: always; }" : ""}
  `;
}

// ── DOCX ──────────────────────────────────────────────────────────────────────

/**
 * Simplified CSS for @turbodocx/html-to-docx.
 * Only properties Word can consume: font-family, colors, borders.
 * h1–h3 use Tolaria accent-blue to match the editor.
 */
export function getDocxStyles(theme: string): string {
  const palette = buildColorPalette(theme === "dark" ? "dark" : "light");
  const text = palette.textPrimary;
  const muted = palette.textMuted;
  const headingBlue = palette.headingBlue;
  const surfaceHead = palette.surfaceHead;
  const surfaceAlt = palette.surfaceAlt;
  const surfaceCode = palette.surfaceCode;
  const link = palette.link;

  return `
    body {
      font-family: 'Segoe UI', Calibri, Arial, sans-serif;
      font-size: 10.5pt;
      color: ${text};
      text-align: left;
    }

    h1 { font-family: 'Segoe UI', Calibri, Arial, sans-serif; font-size: 16pt; font-weight: bold; color: ${headingBlue}; }
    h2 { font-family: 'Segoe UI', Calibri, Arial, sans-serif; font-size: 14pt; font-weight: bold; color: ${headingBlue}; }
    h3 { font-family: 'Segoe UI', Calibri, Arial, sans-serif; font-size: 12pt; font-weight: bold; color: ${headingBlue}; }
    h4 { font-family: 'Segoe UI', Calibri, Arial, sans-serif; font-size: 11pt; font-weight: bold; color: ${text}; }
    h5 { font-family: 'Segoe UI', Calibri, Arial, sans-serif; font-size: 10.5pt; font-weight: bold; color: ${text}; }
    h6 { font-family: 'Segoe UI', Calibri, Arial, sans-serif; font-size: 10pt; font-weight: bold; color: ${muted}; }

    p { margin-bottom: 4pt; }

    code {
      font-family: 'Cascadia Code', Consolas, 'Courier New', monospace;
      font-size: 9.5pt;
      background-color: ${surfaceCode};
    }

    pre {
      font-family: 'Cascadia Code', Consolas, 'Courier New', monospace;
      font-size: 9pt;
      background-color: ${surfaceCode};
      margin-bottom: 6pt;
      padding: 6pt;
    }

    blockquote {
      color: ${muted};
      margin-left: 12pt;
      padding-left: 8pt;
    }

    .html-comment-export {
      font-family: 'Cascadia Code', Consolas, 'Courier New', monospace;
      font-size: 9pt;
      font-style: italic;
      color: #6A9955;
      white-space: pre-wrap;
    }

    table {
      border-collapse: collapse;
      width: auto;
    }
    th {
      background-color: ${surfaceHead};
      font-weight: bold;
      font-family: 'Segoe UI', Calibri, Arial, sans-serif;
      text-align: left;
      padding: 3pt 6pt;
      border: 1px solid #aaaaaa;
    }
    td {
      padding: 3pt 6pt;
      border: 1px solid #aaaaaa;
      vertical-align: top;
    }
    tr:nth-child(even) td { background-color: ${surfaceAlt}; }

    ul, ol { margin-left: 18pt; }
    li { margin-bottom: 2pt; }

    img { max-width: 100%; height: auto; }

    a { color: ${link}; }

    strong { font-weight: bold; }
    s, del { text-decoration: line-through; color: ${muted}; }

    mark, .highlight { background-color: #ffeb3b; color: #1a1a1a; }

    .github-alert {
      border-left: 4px solid #aaaaaa;
      padding: 6pt 12pt;
      margin-bottom: 6pt;
    }
    .github-alert-header {
      font-weight: bold;
      font-size: 9pt;
      margin-bottom: 4pt;
    }
    .github-alert-icon { margin-right: 4pt; }

    .github-alert-note { border-left-color: ${palette.alertColors.NOTE.color}; background-color: ${palette.alertColors.NOTE.bg}; }
    .github-alert-note .github-alert-header { color: ${palette.alertColors.NOTE.color}; }
    .github-alert-tip { border-left-color: ${palette.alertColors.TIP.color}; background-color: ${palette.alertColors.TIP.bg}; }
    .github-alert-tip .github-alert-header { color: ${palette.alertColors.TIP.color}; }
    .github-alert-important { border-left-color: ${palette.alertColors.IMPORTANT.color}; background-color: ${palette.alertColors.IMPORTANT.bg}; }
    .github-alert-important .github-alert-header { color: ${palette.alertColors.IMPORTANT.color}; }
    .github-alert-warning { border-left-color: ${palette.alertColors.WARNING.color}; background-color: ${palette.alertColors.WARNING.bg}; }
    .github-alert-warning .github-alert-header { color: ${palette.alertColors.WARNING.color}; }
    .github-alert-caution { border-left-color: ${palette.alertColors.CAUTION.color}; background-color: ${palette.alertColors.CAUTION.bg}; }
    .github-alert-caution .github-alert-header { color: ${palette.alertColors.CAUTION.color}; }

  `;
}

/**
 * DocumentOptions for @turbodocx/html-to-docx.
 * Typography set here takes precedence over CSS in Word's rendering engine.
 */
export function getDocxDocumentOptions(
  title: string,
  pageView = false,
): object {
  return {
    title,
    font: "Segoe UI",
    fontSize: 21, // half-points = 10.5pt
    margins: {
      top: 1080, // 0.75 inch
      right: 1080,
      bottom: 1080,
      left: 1080,
    },
    table: {
      row: { cantSplit: true },
      borderOptions: { size: 4, stroke: "single", color: "AAAAAA" },
      addSpacingAfter: true,
    },
    heading: {
      heading1: {
        font: "Segoe UI",
        fontSize: 32,
        bold: true,
        spacing: { before: 200, after: 80 },
      },
      heading2: {
        font: "Segoe UI",
        fontSize: 28,
        bold: true,
        spacing: { before: 180, after: 60 },
      },
      heading3: {
        font: "Segoe UI",
        fontSize: 24,
        bold: true,
        spacing: { before: 140, after: 40 },
      },
      heading4: {
        font: "Segoe UI",
        fontSize: 22,
        bold: true,
        spacing: { before: 120, after: 30 },
      },
      heading5: {
        font: "Segoe UI",
        fontSize: 21,
        bold: true,
        spacing: { before: 100, after: 20 },
      },
      heading6: {
        font: "Segoe UI",
        fontSize: 20,
        bold: true,
        spacing: { before: 80, after: 20 },
      },
    },
    footer: pageView,
    pageNumber: pageView,
    preprocessing: { skipHTMLMinify: false },
    imageProcessing: { svgHandling: "convert" as const },
  };
}
