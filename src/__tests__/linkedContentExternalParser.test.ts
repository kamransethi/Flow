// src/__tests__/linkedContentExternalParser.test.ts
import { extractLinkedContentFromParagraph } from "../webview/extensions/linkedContentExternalParser";

// Stub the registry to return a known renderer for .bpmn
jest.mock("../webview/extensions/contentRenderers", () => ({
  getRendererByExtension: (ext: string) => {
    if (ext === ".bpmn") return { format: "bpmn", fileExtension: ".bpmn" };
    if (ext === ".mmd") return { format: "mermaid", fileExtension: ".mmd" };
    if (ext === ".csv")
      return {
        format: "spreadsheet",
        fileExtension: ".csv",
        contentType: "table",
      };
    if (ext === ".docx") return { format: "office", fileExtension: ".docx" };
    if (ext === ".openflow.json")
      return { format: "openflow", fileExtension: ".openflow.json" };
    return undefined;
  },
}));

describe("extractLinkedContentFromParagraph", () => {
  it("leaves a standalone [text](file) link as a plain Markdown link", () => {
    expect(
      extractLinkedContentFromParagraph("[My Process](./my-process.bpmn)"),
    ).toBeNull();
  });

  it("extracts image-style links to registered diagram files", () => {
    expect(
      extractLinkedContentFromParagraph("![Publish flow](media/publish.mmd)"),
    ).toEqual({
      name: "Publish flow",
      filePath: "media/publish.mmd",
      format: "mermaid",
      image: true,
    });
  });

  it("extracts image-style links for document and canvas formats", () => {
    expect(
      extractLinkedContentFromParagraph("![Brief](media/brief.docx)"),
    ).toEqual({
      name: "Brief",
      filePath: "media/brief.docx",
      format: "office",
      image: true,
    });
    expect(
      extractLinkedContentFromParagraph(
        "![Canvas](media/architecture.openflow.json)",
      ),
    ).toEqual({
      name: "Canvas",
      filePath: "media/architecture.openflow.json",
      format: "openflow",
      image: true,
    });
  });

  it("extracts image-style links for table-content (spreadsheet) formats", () => {
    expect(
      extractLinkedContentFromParagraph("![Budget](./budget.csv)"),
    ).toEqual({
      name: "Budget",
      filePath: "./budget.csv",
      format: "spreadsheet",
      image: true,
    });
  });

  it("leaves image-style links to ordinary images to the image parser", () => {
    expect(
      extractLinkedContentFromParagraph("![Photo](media/photo.png)"),
    ).toBeNull();
    expect(
      extractLinkedContentFromParagraph("![Context](media/system.drawio.svg)"),
    ).toBeNull();
  });

  it("returns null for image syntax with an unknown extension", () => {
    expect(
      extractLinkedContentFromParagraph("![Archive](./archive.zip)"),
    ).toBeNull();
  });

  it("returns null for a link with an unknown extension", () => {
    expect(
      extractLinkedContentFromParagraph("[Readme](./readme.md)"),
    ).toBeNull();
  });

  it("returns null for a multi-line paragraph", () => {
    expect(
      extractLinkedContentFromParagraph("![A](./a.bpmn)\n![B](./b.bpmn)"),
    ).toBeNull();
  });

  it("returns null for a link embedded mid-sentence", () => {
    expect(
      extractLinkedContentFromParagraph(
        "See ![My Process](./my-process.bpmn) here",
      ),
    ).toBeNull();
  });

  it("returns null for a paragraph with no link", () => {
    expect(extractLinkedContentFromParagraph("Just some text")).toBeNull();
  });
});
