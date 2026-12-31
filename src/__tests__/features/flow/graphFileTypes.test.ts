import { describe, expect, it } from "@jest/globals";
import {
  graphEditorViewTypeFor,
  normalizeWikiLinkTarget,
} from "../../../core/graph/graphFileTypes";

describe("normalizeWikiLinkTarget", () => {
  it("preserves relative path for attachment targets", () => {
    expect(normalizeWikiLinkTarget("data/notebook-codes.txt")).toBe(
      "data/notebook-codes.txt",
    );
    expect(normalizeWikiLinkTarget("data/sample-notes.csv")).toBe(
      "data/sample-notes.csv",
    );
  });

  it("keeps a note target's folder path, lowercased, without .md", () => {
    // Regression: the folder was dropped, so `[[docs/a/readme]]` was stored
    // as `readme` and a path-qualified link could never disambiguate.
    expect(normalizeWikiLinkTarget("workflow/Note-Orchestration")).toBe(
      "workflow/note-orchestration",
    );
    expect(normalizeWikiLinkTarget("workflow/note-orchestration.md")).toBe(
      "workflow/note-orchestration",
    );
    expect(normalizeWikiLinkTarget("message-queue")).toBe("message-queue");
  });

  it("keeps dots that are not a note extension", () => {
    // Regression: everything after the last dot was stripped as if it were
    // an extension, so `[[v1.2 release]]` was stored as `v1`.
    expect(normalizeWikiLinkTarget("v1.2 release")).toBe("v1.2 release");
  });

  it("strips alias and heading anchor", () => {
    expect(normalizeWikiLinkTarget("data/error-codes.txt|Error Codes")).toBe(
      "data/error-codes.txt",
    );
    expect(normalizeWikiLinkTarget("note#section")).toBe("note");
  });
});

describe("graphEditorViewTypeFor (open graph nodes by file type, P-08)", () => {
  it.each([
    ["/ws/notes/a.md", "flow.editor"],
    ["/ws/notes/B.MARKDOWN", "flow.editor"],
    ["/ws/docs/spec.pdf", "flow.pdf"],
    ["/ws/docs/report.docx", "flow.office"],
    ["/ws/docs/deck.pptx", "flow.office"],
    ["/ws/flows/order.bpmn", "flow.bpmn"],
    ["/ws/decisions/order.dmn", "flow.dmn"],
    ["/ws/forms/intake.form", "flow.form"],
    ["/ws/data/codes.xlsx", "flow.spreadsheet"],
    ["/ws/data/codes.csv", "flow.spreadsheet"],
    ["/ws/art/sketch.excalidraw", "flow.drawing"],
    ["/ws/diagrams/arch.ofk", "flow.ofk"],
    ["/ws/diagrams/flow.mmd", "flow.cliDiagram"],
    ["/ws/diagrams/flow.d2", "flow.cliDiagram"],
    ["/ws/diagrams/flow.dot", "flow.cliDiagram"],
    ["/ws/diagrams/flow.gv", "flow.cliDiagram"],
    ["/ws/pages/report.html", "flow.htmlOutline"],
    ["/ws/canvas/board.openflow.json", "flow.openflowCanvas"],
  ])("%s opens with %s", (file, viewType) => {
    expect(graphEditorViewTypeFor(file)).toBe(viewType);
  });

  it.each(["/ws/img/a.png", "/ws/a.txt", "/ws/Makefile"])(
    "%s opens in the default editor",
    (file) => {
      expect(graphEditorViewTypeFor(file)).toBeNull();
    },
  );
});
