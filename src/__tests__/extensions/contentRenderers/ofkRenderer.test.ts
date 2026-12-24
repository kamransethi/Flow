/** @jest-environment jsdom */

/**
 * Spec 168 US4: the `.ofk` linked-file renderer previews through the host
 * OFK_RENDER client, and LinkedContentNode leaves ```ofk fences to the ofk node.
 */
jest.mock("../../../webview/extensions/ofkRenderClient", () => ({
  requestOfkRender: jest.fn(),
}));
jest.mock("../../../webview/utils/clipboardUtils", () => ({
  copyToClipboard: jest.fn().mockResolvedValue(true),
}));

const posted: Array<Record<string, unknown>> = [];
(window as unknown as { vscode: unknown }).vscode = {
  postMessage: (msg: Record<string, unknown>) => posted.push(msg),
};

import { MessageType } from "../../../shared/messageTypes";
import { requestOfkRender } from "../../../webview/extensions/ofkRenderClient";
import { contentRendererRegistry } from "../../../webview/extensions/contentRenderers";
import "../../../webview/extensions/contentRenderers/ofkRenderer";
import "../../../webview/extensions/contentRenderers/bpmnRenderer";
import { LinkedContentNode } from "../../../webview/extensions/LinkedContentNode";
import type { ContentRenderer } from "../../../webview/extensions/contentRenderers/types";

const request = jest.mocked(requestOfkRender);
const renderer = contentRendererRegistry.get("ofk") as ContentRenderer;
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"></svg>';

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("ofkRenderer", () => {
  beforeEach(() => request.mockReset());

  it("is an external-only .ofk renderer whose fence belongs to the ofk node", () => {
    expect(renderer.fileExtension).toBe(".ofk");
    expect(renderer.requiresExternal).toBe(true);
    expect(renderer.fenceOwnedElsewhere).toBe(true);
  });

  it("renders the host SVG for a linked file", async () => {
    request.mockResolvedValue({
      svg: SVG,
      family: "flowchart",
      views: [],
      view: null,
      problems: [],
    });
    const el = renderer.renderPreview(
      renderer.parseContent("a -> b"),
      "d.ofk",
      {
        draftId: "x",
      },
    );
    await flush();
    expect(request).toHaveBeenCalledWith("a -> b", null, "light");
    expect(el.querySelector("svg")).not.toBeNull();
  });

  it("shows an error with Retry when the host cannot draw", async () => {
    request.mockResolvedValue({
      svg: null,
      family: "",
      views: [],
      view: null,
      problems: [],
      unavailable: "engine missing",
    });
    const el = renderer.renderPreview("a -> b", "d.ofk", { draftId: "x" });
    await flush();
    expect(el.textContent).toContain("engine missing");
    const buttons = Array.from(
      el.querySelectorAll<HTMLButtonElement>(".ui-inline-error-actions button"),
    );
    expect(buttons.map((b) => b.textContent)).toEqual(["Retry", "Open editor"]);
    request.mockClear();
    request.mockResolvedValue({
      svg: SVG,
      family: "flowchart",
      views: [],
      view: null,
      problems: [],
    });
    buttons[0].click();
    await flush();
    expect(request).toHaveBeenCalledTimes(1);
    expect(el.querySelector("svg")).not.toBeNull();
  });

  it("gives the linked card export actions once the SVG is rendered", async () => {
    document.body.innerHTML = "";
    posted.length = 0;
    request.mockResolvedValue({
      svg: SVG,
      family: "flowchart",
      views: [],
      view: null,
      problems: [],
    });
    const el = renderer.renderPreview("a -> b", "./d.ofk", {
      draftId: "x",
      exportName: "notes-diagram-1",
    });
    document.body.appendChild(el);
    await flush();
    const exportBtn = el.querySelector<HTMLButtonElement>(
      '[data-action="export"]',
    )!;
    expect(exportBtn.hidden).toBe(false);
    exportBtn.click();
    document
      .querySelector<HTMLElement>('.ui-menu [data-id="copy-svg"]')!
      .click();
    expect(
      (await import("../../../webview/utils/clipboardUtils")).copyToClipboard,
    ).toHaveBeenCalledWith(SVG);
    el.querySelector<HTMLButtonElement>('[data-action="export"]')!.click();
    document
      .querySelector<HTMLElement>('.ui-menu [data-id="save-svg"]')!
      .click();
    expect(posted).toContainEqual({
      type: MessageType.EXPORT_EMBED_FILE,
      format: "svg",
      suggestedName: "notes-diagram-1.svg",
      data: SVG,
    });
  });

  it("shows the empty state without calling the host", () => {
    const el = renderer.renderPreview("", "d.ofk", { draftId: "x" });
    expect(request).not.toHaveBeenCalled();
    expect(el.textContent).toContain("Empty OpenFlowKit diagram");
  });
});

describe("LinkedContentNode.parseMarkdown", () => {
  const parse = (
    LinkedContentNode as unknown as {
      config: {
        parseMarkdown: (t: unknown, h: unknown) => unknown;
      };
    }
  ).config.parseMarkdown;
  const helpers = {
    createNode: jest.fn(() => "node"),
    createTextNode: jest.fn(() => "text"),
  };

  it("skips ```ofk fences (the ofk node owns them)", () => {
    expect(
      parse({ type: "code", lang: "ofk", text: "a -> b" }, helpers),
    ).toEqual([]);
    expect(helpers.createNode).not.toHaveBeenCalled();
  });

  it("still handles other formats", () => {
    expect(
      parse({ type: "code", lang: "bpmn", text: "<x/>" }, helpers),
    ).not.toEqual([]);
  });
});
