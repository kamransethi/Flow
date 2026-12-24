/** @jest-environment jsdom */
import {
  DEFAULT_PAGE_MARGIN_SETTINGS,
  isWidePage,
  observePageMargins,
  resetPageMarginsForTest,
  updatePageMarginSettings,
} from "../../../webview/utils/pageMargins";

function mountPaper(width: number): HTMLElement {
  const paper = document.createElement("div");
  paper.className = "editor-paper";
  Object.defineProperty(paper, "clientWidth", {
    configurable: true,
    value: width,
  });
  document.body.replaceChildren(paper);
  return paper;
}

afterEach(() => {
  resetPageMarginsForTest();
  document.body.replaceChildren();
});

describe("page margins (spec 215)", () => {
  it("uses roomy margins only above the threshold", () => {
    expect(isWidePage(1000, 1000)).toBe(false);
    expect(isWidePage(1001, 1000)).toBe(true);
  });

  it("applies the configured wide side and top/bottom margins", () => {
    const paper = mountPaper(1400);
    updatePageMarginSettings({ threshold: 1000, side: 96, top: 64 });
    observePageMargins();
    expect(paper.dataset.pageMargins).toBe("wide");
    expect(paper.style.getPropertyValue("--page-pad-side")).toBe("96px");
    expect(paper.style.getPropertyValue("--page-pad-top")).toBe("64px");
    expect(paper.style.getPropertyValue("--page-pad-bottom")).toBe("64px");
  });

  it("leaves narrow pages on the compact CSS defaults", () => {
    const paper = mountPaper(900);
    observePageMargins();
    expect(paper.dataset.pageMargins).toBeUndefined();
    expect(paper.style.getPropertyValue("--page-pad-side")).toBe("");
  });

  it("re-applies when the threshold setting changes", () => {
    const paper = mountPaper(900);
    observePageMargins();
    updatePageMarginSettings({ threshold: 800 });
    expect(paper.dataset.pageMargins).toBe("wide");
    updatePageMarginSettings({
      threshold: DEFAULT_PAGE_MARGIN_SETTINGS.threshold,
    });
    expect(paper.dataset.pageMargins).toBeUndefined();
  });
});
