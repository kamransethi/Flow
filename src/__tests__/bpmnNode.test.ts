import {
  stripFlowPreview,
  extractFlowPreview,
  appendFlowPreview,
  BPMN_STUB,
} from "../webview/extensions/bpmn";

describe("bpmn node utilities", () => {
  it("BPMN_STUB is valid XML starting with xml declaration", () => {
    expect(BPMN_STUB).toContain("<?xml");
    expect(BPMN_STUB).toContain("bpmn:definitions");
  });

  it("stripFlowPreview removes the preview comment", () => {
    const b64 = Buffer.from("<svg/>").toString("base64");
    const content = `<xml/>\n<!-- flow-preview: ${b64} -->`;
    expect(stripFlowPreview(content)).toBe("<xml/>");
  });

  it("stripFlowPreview is a no-op when no comment present", () => {
    expect(stripFlowPreview("<xml/>")).toBe("<xml/>");
  });

  it("extractFlowPreview returns the decoded SVG", () => {
    const svg = '<svg width="100" height="100"/>';
    const b64 = Buffer.from(svg).toString("base64");
    const content = `<xml/>\n<!-- flow-preview: ${b64} -->`;
    expect(extractFlowPreview(content)).toBe(svg);
  });

  it("extractFlowPreview returns null when no comment", () => {
    expect(extractFlowPreview("<xml/>")).toBeNull();
  });

  it("appendFlowPreview adds the encoded comment", () => {
    const svg = "<svg/>";
    const result = appendFlowPreview("<xml/>", svg);
    expect(result).toContain("<!-- flow-preview:");
    expect(extractFlowPreview(result)).toBe(svg);
  });

  it("round-trips previews with non-Latin1 labels", () => {
    const svg = "<svg><text>Meridian — café · 订单</text></svg>";
    const result = appendFlowPreview("<xml/>", svg);
    expect(extractFlowPreview(result)).toBe(svg);
  });
});
