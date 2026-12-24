// src/__tests__/linkedContentHandler.test.ts
import {
  resolveLinkedFilePath,
  updateMarkdownReferencesInText,
} from "../editor/handlers/linkedContentHandler";

describe("resolveLinkedFilePath", () => {
  it("resolves a sibling file path from docPath", () => {
    expect(
      resolveLinkedFilePath("/workspace/notes/design.md", "diagram.bpmn"),
    ).toBe("/workspace/notes/diagram.bpmn");
  });
});

describe("updateMarkdownReferencesInText", () => {
  it("replaces all occurrences of old path with new path", () => {
    const text = "See [diagram](./old.bpmn) and also [other](./old.bpmn).";
    const result = updateMarkdownReferencesInText(
      text,
      "./old.bpmn",
      "./new.bpmn",
    );
    expect(result).toBe(
      "See [diagram](./new.bpmn) and also [other](./new.bpmn).",
    );
  });

  it("does not touch links with different paths", () => {
    const text = "See [other](./different.bpmn).";
    const result = updateMarkdownReferencesInText(
      text,
      "./old.bpmn",
      "./new.bpmn",
    );
    expect(result).toBe("See [other](./different.bpmn).");
  });

  it("handles special regex characters in path", () => {
    const text = "See [a](./my.diagram+v2.bpmn).";
    const result = updateMarkdownReferencesInText(
      text,
      "./my.diagram+v2.bpmn",
      "./new.bpmn",
    );
    expect(result).toBe("See [a](./new.bpmn).");
  });
});
