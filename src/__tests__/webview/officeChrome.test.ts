/** @jest-environment jsdom */
/**
 * Office viewer chrome: derived document titles, shared PanelShell slots and
 * the shared Flow statusbar items.
 */
import {
  buildOfficeChrome,
  deriveDocTitle,
} from "../../webview/office-panel/officeChrome";
import { formatZoom } from "../../webview/core/panelZoom";

describe("officeChrome helpers", () => {
  it("derives a readable title from a file name", () => {
    expect(deriveDocTitle("platform-strategy-review.pptx")).toBe(
      "Platform Strategy Review",
    );
    expect(deriveDocTitle("BCG_Deloitte_Due_Diligence_Deck.pptx")).toBe(
      "BCG Deloitte Due Diligence Deck",
    );
    expect(deriveDocTitle("deck.pptx")).toBe("Deck");
    expect(deriveDocTitle("")).toBe("Document");
  });

  it("formats zoom percentages", () => {
    expect(formatZoom(0.92)).toBe("92%");
    expect(formatZoom(1)).toBe("100%");
    expect(formatZoom(0)).toBe("100%");
    expect(formatZoom(Number.NaN)).toBe("100%");
  });
});

describe("officeChrome structure", () => {
  it("builds the shared PanelShell with slots and the shared statusbar", () => {
    const chrome = buildOfficeChrome();
    document.body.append(chrome.el);
    chrome.setDocument("docx", "report.docx");

    expect(chrome.el.classList.contains("ui-panel-shell")).toBe(true);
    expect(chrome.el.querySelector(".office-titlebar")).toBeNull();
    expect(chrome.el.querySelector(".office-ribbon")).toBeNull();
    expect(chrome.el.querySelector(".ui-panel-shell-name")?.textContent).toBe(
      "Report",
    );
    // The humanised title is derived from the file name, so the duplicate
    // file name is dropped (ADR 0042 title contract); the panel title carries it.
    expect(
      chrome.el.querySelector<HTMLElement>(".ui-panel-shell-file")?.hidden,
    ).toBe(true);
    expect(
      chrome.el.querySelector<HTMLElement>(".ui-panel-shell-name")?.title,
    ).toBe("Report");
    expect(chrome.presentButton.hidden).toBe(true);
    const primary = chrome.el.querySelector('[data-slot="primary"]')!;
    expect(primary.contains(chrome.navPrev)).toBe(true);
    expect(primary.contains(chrome.pageInput)).toBe(true);
    expect(primary.contains(chrome.pageCount)).toBe(true);
    expect(primary.contains(chrome.navNext)).toBe(true);
    expect(primary.contains(chrome.findButton)).toBe(true);
    const zoom = chrome.el.querySelector('[data-slot="zoom"]')!;
    expect(zoom.contains(chrome.zoomOutButton)).toBe(true);
    expect(zoom.contains(chrome.zoomReadout)).toBe(true);
    expect(zoom.contains(chrome.zoomInButton)).toBe(true);
    expect(
      chrome.el.querySelector<HTMLElement>('[data-slot="fit"]')?.hidden,
    ).toBe(true);
    expect(
      chrome.el.querySelector('[data-slot="fit"]')?.childElementCount,
    ).toBe(0);
    expect(
      chrome.el
        .querySelector('[data-slot="export"]')!
        .contains(chrome.presentButton),
    ).toBe(true);
    expect(chrome.el.querySelector(".office-title-tag")).toBeNull();
    expect(chrome.el.querySelector(".office-cmd-search")).toBeNull();
    expect(chrome.el.querySelector(".office-info-btn")).toBeNull();
    expect(chrome.el.querySelector(".office-readonly-btn")).toBeNull();

    const docStatus = chrome.el.querySelector(".flow-statusbar")?.textContent;
    expect(docStatus).toContain("Page 1 of 1");
    expect(docStatus).not.toContain("Read-only");
    expect(docStatus).not.toContain("Document unchanged");
    expect(docStatus).not.toContain("Continuous scroll");
    expect(docStatus).not.toContain("Offline viewer");
    expect(chrome.el.querySelector(".flow-status-theme")).not.toBeNull();
    expect(chrome.el.querySelector(".flow-status-mode-toggle")).not.toBeNull();

    chrome.setDocument("pptx", "platform-strategy-review.pptx");
    expect(chrome.presentButton.hidden).toBe(false);
    expect(chrome.el.querySelector(".ui-panel-shell-name")?.textContent).toBe(
      "Platform Strategy Review",
    );
    expect(chrome.pageInput.getAttribute("aria-label")).toBe("Slide number");
    expect(
      chrome.el.querySelector(".flow-statusbar")?.textContent,
    ).not.toContain("16:9 A Continuous scroll");
    chrome.setFindStatus("Find: 1 of 3 matches", true);
    expect(chrome.statusFind.hidden).toBe(false);
    expect(chrome.statusFind.textContent).toBe("Find: 1 of 3 matches");
  });
});
