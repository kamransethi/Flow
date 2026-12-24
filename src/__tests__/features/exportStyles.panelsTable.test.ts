/** @jest-environment jsdom */
/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

import { buildExportHTML } from "../../features/exportStyles";
import { walkPmJson } from "../../features/documentSerializer/walker";
import { createHtmlRenderer } from "../../features/documentSerializer/renderers/htmlRenderer";
import type { ProseMirrorJSON } from "../../features/documentSerializer/types";
import { buildPanelsTestEditor } from "../extensions/panels/testEditorHelper";

/**
 * Spec 121 FR-022: panel icons are dropped from HTML/PDF/DOCX export — no
 * glyph and no shortcode text, for both the codicon (`:check:`) and the
 * icon-set (`:icon[set:name]:`) forms. This drives the REAL export path:
 * markdown → editor (panelCellIcon lifts the icon line into the `panelIcon`
 * cell attr) → `editor.getJSON()` (what `collectDocumentPayload` sends) →
 * `walkPmJson` + HtmlRenderer (what `exportDocumentFromPayload` runs) →
 * `buildExportHTML` for each format.
 */
describe("panels table icons in export (spec 121 FR-022)", () => {
  const SOURCE = [
    "::: panels",
    "| :check:<br>Codicon title | :icon[ph:rocket-bold]:<br>Phosphor title | :icon[fa6-brands:github]:<br>Brands title |",
    "| --- | --- | --- |",
    "| :icon[fa6-solid:house]:<br>Solid body | :icon[ph:not-real]:<br>Unknown body | Plain body |",
    ":::",
  ].join("\n");

  function exportedContentHtml(): string {
    const editor = buildPanelsTestEditor(["panelsTableWrapper"]);
    editor.commands.setContent(SOURCE, { contentType: "markdown" });
    const doc = editor.getJSON() as unknown as ProseMirrorJSON;
    editor.destroy();
    return walkPmJson(doc, createHtmlRenderer(), {
      assets: new Map(),
      localImages: new Map(),
    });
  }

  it.each(["pdf", "docx"] as const)(
    "%s export keeps the cell text but drops every icon glyph and shortcode",
    (format) => {
      const out = buildExportHTML(exportedContentHtml(), "light", format);
      for (const text of [
        "Codicon title",
        "Phosphor title",
        "Brands title",
        "Solid body",
        "Unknown body",
        "Plain body",
      ]) {
        expect(out).toContain(text);
      }
      for (const leaked of [
        ":check:",
        ":icon[",
        "rocket-bold",
        "fa6-",
        "ph:",
        "not-real",
        "codicon",
        "icon-svg",
        "data-panel-icon",
      ]) {
        expect(out).not.toContain(leaked);
      }
    },
  );
});

// buildExportHTML's own contract: it never substitutes an icon glyph for
// cell text. In the real pipeline a panel icon never reaches it as text at
// all (it lives in the `panelIcon` attr, which the export walker ignores —
// see the FR-022 suite above); these cover hand-built HTML only.
describe("exportStyles — panels table icon shortcode in export (I5 fix)", () => {
  // I5 fix (final whole-branch review): the old substitution replaced
  // `:iconname:` with `<i class="codicon codicon-${name}"></i>`, which
  // rendered as an invisible, empty element in real PDF/DOCX output because
  // this export pipeline has no codicon font embedded anywhere. The fix
  // removes the substitution entirely — the shortcode now stays visible as
  // plain text in export, matching the old (pre-rebuild) implementation's
  // documented reasoning, for BOTH an icon-with-title cell and an
  // icon-only cell (no trailing <br>, which the old regex-gap left
  // inconsistently untouched anyway).
  it("leaves a panels-mode cell's leading :iconname: shortcode untouched and visible, for both PDF and DOCX", () => {
    const contentHtml =
      '<table data-display-mode="panels"><tr><td><p>:info:<br>Title A<br>Body A</p></td></tr></table>';
    const pdfOut = buildExportHTML(contentHtml, "light", "pdf");
    expect(pdfOut).toContain(":info:<br>");
    expect(pdfOut).not.toContain("codicon-info");
    expect(pdfOut).not.toContain("panel-icon-glyph-exported");

    const docxOut = buildExportHTML(contentHtml, "light", "docx");
    expect(docxOut).toContain(":info:");
    expect(docxOut).not.toContain("codicon-info");
  });

  it("leaves an icon-only cell (no title, no trailing <br>) untouched too", () => {
    const contentHtml =
      '<table data-display-mode="panels"><tr><td><p>:info:</p></td></tr></table>';
    const out = buildExportHTML(contentHtml, "light", "pdf");
    expect(out).toContain(":info:");
    expect(out).not.toContain("codicon-info");
  });

  it("does not touch a plain (non-panels) table's cell text even if it happens to contain a colon-wrapped word", () => {
    const contentHtml =
      "<table><tr><td><p>:not-an-icon-just-text:</p></td></tr></table>";
    const out = buildExportHTML(contentHtml, "light", "pdf");
    expect(out).toContain(":not-an-icon-just-text:");
  });
});
