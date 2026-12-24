/** @jest-environment jsdom */

import { CustomImage } from "../../../webview/extensions/customImage";
import { emitExtensionEvent } from "../../../webview/core/extensionEventBus";

jest.mock("../../../webview/core/extensionEventBus", () => ({
  emitExtensionEvent: jest.fn(),
}));

function buildWrapper(attrs: Record<string, unknown>): HTMLElement {
  const extension = CustomImage.configure({
    allowBase64: true,
    HTMLAttributes: { class: "markdown-image" },
  });

  const nodeViewFactory = (
    extension as unknown as {
      config: {
        addNodeView: () => (args: {
          node: unknown;
          HTMLAttributes: unknown;
          editor: unknown;
          extension?: unknown;
        }) => { dom: HTMLElement };
      };
    }
  ).config.addNodeView();

  const nodeView = nodeViewFactory({
    node: { attrs },
    HTMLAttributes: { class: "markdown-image" },
    editor: {},
    extension: { options: { getShowImageHoverOverlay: () => false } },
  });

  return nodeView.dom;
}

describe("CustomImage double-click — system image viewer", () => {
  beforeEach(() => {
    delete (window as unknown as { resolveImagePath?: unknown })
      .resolveImagePath;
    jest.clearAllMocks();
  });

  it("emits image:open-system-viewer for a regular local image", () => {
    const wrapper = buildWrapper({
      src: "./diagram.png",
      "markdown-src": "./diagram.png",
      alt: "alt",
    });

    wrapper.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));

    expect(emitExtensionEvent).toHaveBeenCalledWith(
      "image:open-system-viewer",
      { path: "./diagram.png" },
    );
  });

  it("does not emit for .drawio.svg images (handled by the drawio branch)", () => {
    const wrapper = buildWrapper({
      src: "./diagram.drawio.svg",
      "markdown-src": "./diagram.drawio.svg",
      alt: "alt",
    });

    wrapper.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));

    expect(emitExtensionEvent).toHaveBeenCalledWith("image:open-drawio", {
      path: "./diagram.drawio.svg",
    });
    expect(emitExtensionEvent).not.toHaveBeenCalledWith(
      "image:open-system-viewer",
      expect.anything(),
    );
  });

  it("does not emit for remote (http) images", () => {
    const wrapper = buildWrapper({
      src: "https://example.com/diagram.png",
      "markdown-src": "https://example.com/diagram.png",
      alt: "alt",
    });

    wrapper.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));

    expect(emitExtensionEvent).not.toHaveBeenCalled();
  });

  it("does not emit for data: URI images", () => {
    const wrapper = buildWrapper({
      src: "data:image/png;base64,abc123",
      "markdown-src": null,
      alt: "alt",
    });

    wrapper.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));

    expect(emitExtensionEvent).not.toHaveBeenCalled();
  });
});
