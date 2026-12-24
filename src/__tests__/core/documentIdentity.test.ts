import {
  documentNameFromPath,
  getDocumentIdentity,
  resolveDocumentIdentity,
  setDocumentIdentity,
} from "../../webview/core/documentIdentity";

describe("documentIdentity", () => {
  beforeEach(() =>
    setDocumentIdentity({ documentName: "", documentSubtitle: "" }),
  );

  it("stores the host document name and workspace subtitle", () => {
    setDocumentIdentity({
      documentName: "payments-onboarding.md",
      documentSubtitle: "payments-project / docs",
    });
    expect(getDocumentIdentity()).toEqual({
      name: "payments-onboarding.md",
      subtitle: "payments-project / docs",
    });
  });

  it("keeps the known identity when a later message omits fields", () => {
    setDocumentIdentity({
      documentName: "note.md",
      documentSubtitle: "notes",
    });
    setDocumentIdentity({ documentName: "renamed.md" });
    expect(getDocumentIdentity()).toEqual({
      name: "renamed.md",
      subtitle: "notes",
    });
  });

  it("falls back to the document path and then Untitled", () => {
    expect(documentNameFromPath("/workspace/docs/note.md")).toBe("note.md");
    expect(documentNameFromPath("C:\\notes\\page.md")).toBe("page.md");
    expect(documentNameFromPath(undefined)).toBe("Untitled");
    expect(
      resolveDocumentIdentity({ name: "", subtitle: "" }, "/a/b.md"),
    ).toEqual({ name: "b.md", subtitle: "" });
  });
});
