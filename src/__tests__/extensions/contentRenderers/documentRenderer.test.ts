/** @jest-environment jsdom */

/**
 * Linked document renderers: image-syntax previews for Word/PowerPoint, PDF,
 * HTML outlines, spreadsheets and the OpenFlowKit canvas. HTML renders a
 * sandboxed inline page; document cards open the real Flow viewer in a tab.
 */

import { MessageType } from "../../../shared/messageTypes";
import {
  contentRendererRegistry,
  getRendererByExtension,
} from "../../../webview/extensions/contentRenderers";
import "../../../webview/extensions/contentRenderers/documentRenderer";
import "../../../webview/extensions/contentRenderers/spreadsheetRenderer";

const posted: Array<Record<string, unknown>> = [];
(window as unknown as { vscode: unknown }).vscode = {
  postMessage: (msg: Record<string, unknown>) => posted.push(msg),
};

beforeEach(() => {
  document.body.innerHTML = "";
  posted.length = 0;
});

describe("linked document renderers", () => {
  it("maps document extensions to their renderers", () => {
    expect(getRendererByExtension(".docx")?.format).toBe("office");
    expect(getRendererByExtension(".pptx")?.format).toBe("office");
    expect(getRendererByExtension(".pdf")?.format).toBe("pdf");
    expect(getRendererByExtension(".html")?.format).toBe("html");
    expect(getRendererByExtension(".htm")?.format).toBe("html");
    expect(getRendererByExtension(".openflow.json")?.format).toBe("openflow");
    expect(getRendererByExtension(".xlsx")?.format).toBe("spreadsheet");
    expect(getRendererByExtension(".csv")?.format).toBe("spreadsheet");
    expect(getRendererByExtension(".tsv")?.format).toBe("spreadsheet");
  });

  it("renders an HTML file inline in a sandboxed iframe", () => {
    const renderer = contentRendererRegistry.get("html")!;
    const host = document.createElement("div");
    document.body.appendChild(host);
    const el = renderer.renderPreview(
      "<h1>Quarterly review</h1><script>alert(1)</script>",
      "media/review.html",
      { draftId: "draft-1" },
    );
    host.appendChild(el);
    const frame = el.querySelector<HTMLIFrameElement>(
      "iframe.html-renderer-frame",
    );
    expect(frame).not.toBeNull();
    expect(frame?.getAttribute("sandbox")).toBe("");
    expect(frame?.getAttribute("srcdoc")).toContain("Quarterly review");
    expect(el.dataset.state).toBe("ready");
  });

  it("shows a document card with an open action and opens the file link", () => {
    const renderer = contentRendererRegistry.get("pdf")!;
    const host = document.createElement("div");
    document.body.appendChild(host);
    const el = renderer.renderPreview("binary", "media/brochure.pdf", {
      draftId: "draft-1",
    });
    host.appendChild(el);
    expect(el.dataset.embedType).toBe("document");
    expect(el.textContent).toContain("PDF document");
    renderer.openEditor("binary", "req-1", "media/brochure.pdf");
    expect(posted).toContainEqual({
      type: MessageType.OPEN_FILE_LINK,
      path: "media/brochure.pdf",
    });
  });
});
