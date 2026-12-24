/** @jest-environment jsdom */
import { productionMarkdownPipeline } from "../../helpers/productionSchema";
import { serializeDocToHtml } from "../../../webview/utils/docSerializer";
import { buildOutlineFromEditor } from "../../../webview/utils/outline";
import { walkPmJson } from "../../../features/documentSerializer/walker";
import { createHtmlRenderer } from "../../../features/documentSerializer/renderers/htmlRenderer";

const { markdown, schema } = productionMarkdownPipeline();

function editorFor(md: string) {
  const doc = schema.nodeFromJSON(markdown.parse(md));
  return { state: { doc, schema } } as never;
}

describe("review comments excluded from exports and outline (spec 203)", () => {
  it("export HTML contains no comment text", () => {
    const md = [
      "# Plan",
      "",
      "Visible sentence %% Dana: secret review note %% continues.",
      "",
      "%% Priya: block secret note %%",
    ].join("\n");
    const { html } = serializeDocToHtml(editorFor(md));
    expect(html).toContain("Visible sentence");
    expect(html).not.toMatch(/secret review note|block secret note|Dana|Priya/);
  });

  it("outline heading labels exclude comment text", () => {
    const outline = buildOutlineFromEditor(
      editorFor("# Title %% Dana: hidden note %%\n"),
    );
    expect(outline.map((o) => o.text)).toEqual(["Title"]);
  });

  it("the document serializer export walker drops review comments", () => {
    const md = [
      "Visible %% Dana: hidden inline %% text.",
      "",
      "%% Priya: hidden block %%",
    ].join("\n");
    const json = markdown.parse(md) as unknown as Parameters<
      typeof walkPmJson
    >[0];
    const html = walkPmJson(json, createHtmlRenderer(), {
      assets: new Map(),
      localImages: new Map(),
    });
    expect(html).toContain("Visible");
    expect(html).not.toMatch(/hidden inline|hidden block|Dana|Priya/);
  });
});
