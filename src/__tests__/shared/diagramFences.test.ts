import {
  DIAGRAM_FENCE_DESCRIPTORS,
  diagramFenceDescriptor,
  isDiagramNodeType,
  isExternalPreviewDiagramFormat,
  isInlineLinkedDiagramFormat,
  previewSvgSelectorFor,
} from "../../shared/diagramFences";

describe("shared diagram fence descriptors", () => {
  it("keeps the inline node types and linked formats the webview expects", () => {
    expect(isDiagramNodeType("mermaid")).toBe(true);
    expect(isDiagramNodeType("ofk")).toBe(true);
    expect(isDiagramNodeType("drawio")).toBe(true);
    expect(isDiagramNodeType("excalidraw")).toBe(true);
    expect(isDiagramNodeType("paragraph")).toBe(false);

    expect(isInlineLinkedDiagramFormat("drawing")).toBe(true);
    expect(isInlineLinkedDiagramFormat("bpmn")).toBe(true);
    expect(isInlineLinkedDiagramFormat("dmn")).toBe(true);
    expect(isInlineLinkedDiagramFormat("form")).toBe(true);
    expect(isInlineLinkedDiagramFormat("spreadsheet")).toBe(false);

    expect(isExternalPreviewDiagramFormat("drawing")).toBe(true);
    expect(isExternalPreviewDiagramFormat("bpmn")).toBe(true);
    expect(isExternalPreviewDiagramFormat("dmn")).toBe(true);
    expect(isExternalPreviewDiagramFormat("form")).toBe(false);
    expect(isExternalPreviewDiagramFormat("gantt")).toBe(false);
  });

  it("records the rendered output type and card capabilities per format", () => {
    expect(DIAGRAM_FENCE_DESCRIPTORS.mermaid).toMatchObject({
      output: "svg",
      inlineTextCard: true,
      viewer: true,
    });
    expect(DIAGRAM_FENCE_DESCRIPTORS.ofk).toMatchObject({
      output: "svg",
      inlineTextCard: true,
      viewer: true,
    });
    expect(DIAGRAM_FENCE_DESCRIPTORS.drawio.output).toBe("png");
    expect(DIAGRAM_FENCE_DESCRIPTORS.bpmn).toMatchObject({
      output: "svg",
      inlineTextCard: false,
      viewer: false,
    });
    expect(DIAGRAM_FENCE_DESCRIPTORS.dmn).toMatchObject({
      output: "svg",
      inlineTextCard: false,
      viewer: false,
      externalPreview: true,
    });
    expect(DIAGRAM_FENCE_DESCRIPTORS.form).toMatchObject({
      output: "svg",
      inlineTextCard: false,
      viewer: false,
      previewSvgSelector: null,
      externalPreview: false,
    });
    expect(DIAGRAM_FENCE_DESCRIPTORS.d2).toMatchObject({
      nodeType: "d2",
      output: "svg",
      inlineTextCard: true,
      viewer: true,
    });
    expect(DIAGRAM_FENCE_DESCRIPTORS.dot).toMatchObject({
      nodeType: "dot",
      viewer: true,
    });
  });

  it("exposes preview selectors only for linked SVG cards", () => {
    expect(previewSvgSelectorFor("drawing")).toBe(
      ".drawing-block-svg-preview svg",
    );
    expect(previewSvgSelectorFor("bpmn")).toBe(".bpmn-block-svg-preview svg");
    expect(previewSvgSelectorFor("dmn")).toBe(".dmn-block-svg-preview svg");
    expect(previewSvgSelectorFor("form")).toBeNull();
    expect(previewSvgSelectorFor("mermaid")).toBeNull();
    expect(diagramFenceDescriptor("unknown")).toBeUndefined();
  });
});
