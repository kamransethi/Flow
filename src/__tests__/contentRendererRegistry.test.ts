// src/__tests__/contentRendererRegistry.test.ts
import {
  contentRendererRegistry,
  registerRenderer,
  getRendererByExtension,
  type ContentRenderer,
} from "../webview/extensions/contentRenderers";
import "../webview/extensions/contentRenderers/spreadsheetRenderer";
import "../webview/extensions/contentRenderers/bpmnRenderer";

const mockRenderer: ContentRenderer = {
  format: "test",
  fileExtension: ".test",
  parseContent: (raw) => raw,
  renderPreview: () => document.createElement("div"),
  openEditor: () => {},
  onSaved: "testSaved" as any,
  extractSavedContent: () => "",
  serializeContent: (d) => String(d),
  defaultFilename: (doc, i) => `${doc}-test-${i}.test`,
  stub: "stub content",
};

describe("contentRendererRegistry", () => {
  it("registers a renderer by format", () => {
    registerRenderer(mockRenderer);
    expect(contentRendererRegistry.get("test")).toBe(mockRenderer);
  });

  it("looks up a renderer by file extension", () => {
    registerRenderer(mockRenderer);
    expect(getRendererByExtension(".test")).toBe(mockRenderer);
  });

  it("returns undefined for unknown extension", () => {
    expect(getRendererByExtension(".unknown")).toBeUndefined();
  });
});

describe("capability flags", () => {
  it("spreadsheet renderer requires external storage and table content", () => {
    const renderer = contentRendererRegistry.get("spreadsheet");
    expect(renderer?.requiresExternal).toBe(true);
    expect(renderer?.contentType).toBe("table");
  });

  it("defaults new spreadsheets to .xlsx sidecars", () => {
    const renderer = contentRendererRegistry.get("spreadsheet");
    expect(renderer?.fileExtension).toBe(".xlsx");
    expect(renderer?.defaultFilename("budget", 2)).toBe(
      "budget-spreadsheet-2.xlsx",
    );
  });

  it("other renderers default to inline-capable text content", () => {
    const renderer = contentRendererRegistry.get("bpmn");
    expect(renderer?.requiresExternal).toBeFalsy();
    expect(renderer?.contentType ?? "text").toBe("text");
  });
});
