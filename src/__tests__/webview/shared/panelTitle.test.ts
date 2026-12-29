import {
  deriveDocTitle,
  fileNameRestatesTitle,
  splitPanelTitle,
} from "../../../webview/shared/panelTitle";

describe("panelTitle", () => {
  it("splits a host title into panel name and file name", () => {
    expect(splitPanelTitle("Outline — deck.html", "Outline")).toEqual({
      title: "Outline",
      fileName: "deck.html",
    });
    expect(splitPanelTitle("Outline", "Outline")).toEqual({ title: "Outline" });
  });

  it("humanises a file name stem", () => {
    expect(deriveDocTitle("Quarterly-Roadmap.docx")).toBe("Quarterly Roadmap");
  });

  it("recognises a file name that only restates the title", () => {
    expect(
      fileNameRestatesTitle(
        "Quarterly Roadmap",
        "Quarterly-Roadmap-Final.docx",
      ),
    ).toBe(false);
    expect(
      fileNameRestatesTitle("Quarterly Roadmap", "quarterly-roadmap.docx"),
    ).toBe(true);
    expect(
      fileNameRestatesTitle(
        "Quarterly Website Redesign Launch Checklist Final Review",
        "Quarterly-Website-Redesign-Launch-Checklist-Final-Review.docx",
      ),
    ).toBe(true);
    expect(fileNameRestatesTitle("D2", "arch.d2")).toBe(false);
    expect(fileNameRestatesTitle("D2", "d2.d2")).toBe(true);
    expect(fileNameRestatesTitle("Outline", undefined)).toBe(false);
  });
});
