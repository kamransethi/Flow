/** @jest-environment jsdom */

/**
 * Upload/export captures linked diagrams from their rendered cards, but
 * linked files load only as they scroll into view. A drawing the user never
 * scrolled to used to be exported with no image ("has no rendered image").
 */

import type { Editor } from "@tiptap/core";
import { MessageType } from "../../../shared/messageTypes";
import { resetExternalResourceBrokerForTests } from "../../../webview/core/externalResourceBroker";
import { waitForExternalPreview } from "../../../webview/utils/externalPreviewReadiness";
import { collectDocumentPayload } from "../../../webview/utils/exportContent";

const SELECTOR = ".drawing-block-svg-preview svg";

// Linked blocks never scroll into view in these tests.
class NeverIntersecting {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const readPaths: string[] = [];
window.addEventListener("linkedContent:readFile", (e: Event) => {
  readPaths.push((e as CustomEvent<{ filePath: string }>).detail.filePath);
});
function readRequests(): string[] {
  readPaths.length = 0;
  return readPaths;
}

function postMissing(filePath: string) {
  window.dispatchEvent(
    new MessageEvent("message", {
      data: { type: MessageType.LINKED_FILE_CHANGED, filePath, exists: false },
    }),
  );
}

function addPreview(host: HTMLElement) {
  const wrapper = document.createElement("div");
  wrapper.className = "drawing-block-svg-preview";
  wrapper.appendChild(
    document.createElementNS("http://www.w3.org/2000/svg", "svg"),
  );
  host.appendChild(wrapper);
}

describe("waitForExternalPreview", () => {
  beforeEach(() => {
    (window as unknown as Record<string, unknown>).IntersectionObserver =
      NeverIntersecting;
  });
  afterEach(() => {
    resetExternalResourceBrokerForTests();
    delete (window as unknown as Record<string, unknown>).IntersectionObserver;
    jest.useRealTimers();
  });

  it("resolves at once when the preview is already rendered", async () => {
    const host = document.createElement("div");
    addPreview(host);
    const reads = readRequests();
    await waitForExternalPreview(host, "a.excalidraw", SELECTOR);
    expect(reads).toEqual([]);
  });

  it("loads a deferred file and resolves when its preview appears", async () => {
    const host = document.createElement("div");
    const reads = readRequests();
    let settled = false;
    const wait = waitForExternalPreview(host, "b.excalidraw", SELECTOR).then(
      () => {
        settled = true;
      },
    );
    expect(reads).toEqual(["b.excalidraw"]);
    await Promise.resolve();
    expect(settled).toBe(false);
    addPreview(host);
    await wait;
    expect(settled).toBe(true);
  });

  it("stops waiting when the file is missing", async () => {
    const host = document.createElement("div");
    const wait = waitForExternalPreview(host, "c.excalidraw", SELECTOR);
    postMissing("c.excalidraw");
    await expect(wait).resolves.toBeUndefined();
  });

  it("gives up after the timeout", async () => {
    jest.useFakeTimers();
    const host = document.createElement("div");
    const wait = waitForExternalPreview(host, "d.excalidraw", SELECTOR, 500);
    jest.advanceTimersByTime(500);
    await expect(wait).resolves.toBeUndefined();
  });

  it("collectDocumentPayload loads a linked drawing that was never shown", async () => {
    const reads = readRequests();
    const host = document.createElement("div");
    const editor = {
      getJSON: () => ({ type: "doc", content: [] }),
      view: { nodeDOM: () => host },
      state: {
        doc: {
          descendants: (cb: (node: unknown, pos: number) => boolean) => {
            cb(
              {
                type: { name: "linkedContent" },
                attrs: {
                  format: "drawing",
                  mode: "external",
                  filePath: "assets/e.excalidraw",
                },
              },
              0,
            );
          },
        },
      },
    } as unknown as Editor;

    const payload = collectDocumentPayload(editor, "pdf", "/workspace/doc.md");
    await Promise.resolve();
    expect(reads).toEqual(["assets/e.excalidraw"]);
    postMissing("assets/e.excalidraw");
    const result = await payload;
    expect(result.assets).toEqual([
      { nodeId: "drawing-external-0", format: "drawing", pngDataUrl: "" },
    ]);
  });
});
