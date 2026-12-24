// src/__tests__/linkedContentNode.test.ts
import { buildLinkedContentFilename } from "../webview/extensions/LinkedContentNode";

describe("LinkedContentNode utilities", () => {
  it("buildLinkedContentFilename creates document-based filename", () => {
    expect(buildLinkedContentFilename("design-doc", "bpmn", 0)).toBe(
      "design-doc-bpmn-1.bpmn",
    );
  });

  it("buildLinkedContentFilename uses 1-based index", () => {
    expect(buildLinkedContentFilename("notes", "dmn", 2)).toBe(
      "notes-dmn-3.dmn",
    );
  });

  it("uses format as extension fallback when no renderer registered", () => {
    expect(buildLinkedContentFilename("doc", "unknown", 0)).toBe(
      "doc-unknown-1.unknown",
    );
  });

  it("builds a .form filename from the form renderer extension", () => {
    expect(buildLinkedContentFilename("notes", "form", 1)).toBe(
      "notes-form-2.form",
    );
  });
});
