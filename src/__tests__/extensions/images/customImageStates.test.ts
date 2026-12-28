/** @jest-environment jsdom */

import * as fs from "fs";
import * as path from "path";
import { CustomImage } from "../../../webview/extensions/customImage";
import { MessageType } from "../../../shared/messageTypes";

jest.mock("../../../webview/core/extensionEventBus", () => ({
  emitExtensionEvent: jest.fn(),
}));

let mockHostApi: { postMessage: jest.Mock } | null = null;
jest.mock("../../../webview/utils/vscodeApi", () => ({
  getVscodeApi: () => mockHostApi,
}));

type NodeViewResult = {
  dom: HTMLElement;
  stopEvent?: (event: Event) => boolean;
};

function buildNodeView(
  attrs: Record<string, unknown>,
  opts: { editor?: unknown; getPos?: () => number } = {},
): NodeViewResult {
  const extension = CustomImage.configure({
    allowBase64: true,
    HTMLAttributes: { class: "markdown-image" },
  });
  const factory = (
    extension as unknown as {
      config: {
        addNodeView: () => (args: Record<string, unknown>) => NodeViewResult;
      };
    }
  ).config.addNodeView();
  return factory({
    node: { attrs, nodeSize: 1 },
    HTMLAttributes: { class: "markdown-image" },
    editor: opts.editor ?? {},
    getPos: opts.getPos,
  });
}

type TestWindow = Window & {
  resolveImagePath?: (p: string) => Promise<string>;
  _pendingImageReplaceTarget?: HTMLImageElement;
};

describe("CustomImage rendering states", () => {
  const w = window as unknown as TestWindow;

  afterEach(() => {
    delete w.resolveImagePath;
    mockHostApi = null;
    delete w._pendingImageReplaceTarget;
  });

  it("renders the title as a display-only caption below the image", () => {
    const { dom } = buildNodeView({
      src: "https://example.com/a.png",
      alt: "Alt",
      title: "A caption",
    });
    const caption = dom.querySelector(".image-caption");
    expect(caption?.textContent).toBe("A caption");
    expect(caption?.getAttribute("contenteditable")).toBe("false");
    // Caption follows the image.
    expect(dom.querySelector("img")?.nextElementSibling).toBe(caption);
  });

  it("renders no caption without a title", () => {
    const { dom } = buildNodeView({ src: "https://example.com/a.png" });
    expect(dom.querySelector(".image-caption")).toBeNull();
  });

  it("shows a skeleton while a relative path resolves and keeps the real alt", () => {
    w.resolveImagePath = () => new Promise<string>(() => undefined);
    const { dom } = buildNodeView({
      src: "./pic.png",
      "markdown-src": "./pic.png",
      alt: "Diagram",
    });
    const img = dom.querySelector("img");
    expect(img?.alt).toBe("Diagram");
    expect(img?.alt).not.toMatch(/Loading/);
    expect(dom.classList.contains("image-loading")).toBe(true);
    expect(dom.getAttribute("aria-busy")).toBe("true");

    img?.dispatchEvent(new Event("load"));
    expect(dom.classList.contains("image-loading")).toBe(false);
    expect(dom.hasAttribute("aria-busy")).toBe(false);
  });

  it("shows the missing-file card with path, Locate file and Remove on error", () => {
    const postMessage = jest.fn();
    mockHostApi = { postMessage };
    const run = jest.fn();
    const deleteRange = jest.fn(() => ({ run }));
    const focus = jest.fn(() => ({ deleteRange }));
    const editor = { chain: () => ({ focus }) };
    const { dom, stopEvent } = buildNodeView(
      { src: "./gone.png", "markdown-src": "./gone.png", alt: "Gone" },
      { editor, getPos: () => 5 },
    );
    const img = dom.querySelector("img") as HTMLImageElement;
    img.dispatchEvent(new Event("error"));

    expect(dom.classList.contains("image-missing")).toBe(true);
    const card = dom.querySelector(".image-missing-card") as HTMLElement;
    expect(card).not.toBeNull();
    expect(card.querySelector(".codicon-file-media")).not.toBeNull();
    expect(card.querySelector(".image-missing-path")?.textContent).toBe(
      "./gone.png",
    );

    const buttons = Array.from(card.querySelectorAll("button"));
    expect(buttons.map((b) => b.textContent)).toEqual([
      "Locate file",
      "Remove",
    ]);
    expect(stopEvent?.(new MouseEvent("mousedown"))).toBe(false);

    buttons[0].click();
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.BROWSE_LOCAL_FILE,
    });
    expect(w._pendingImageReplaceTarget).toBe(img);

    buttons[1].click();
    expect(deleteRange).toHaveBeenCalledWith({ from: 5, to: 6 });
    expect(run).toHaveBeenCalled();

    // Loading again (Refresh / Locate) clears the missing state.
    img.dispatchEvent(new Event("load"));
    expect(dom.classList.contains("image-missing")).toBe(false);
  });

  it("lets the card's buttons receive events (stopEvent)", () => {
    const { dom, stopEvent } = buildNodeView({ src: "./x.png" });
    const card = dom.querySelector(".image-missing-card") as HTMLElement;
    const button = document.createElement("button");
    card.appendChild(button);
    const evt = new MouseEvent("mousedown");
    Object.defineProperty(evt, "target", { value: button });
    expect(stopEvent?.(evt)).toBe(true);
  });

  it("lets a click on the card body select the node (stopEvent false)", () => {
    const { dom, stopEvent } = buildNodeView({ src: "./x.png" });
    const path = dom.querySelector(".image-missing-path") as HTMLElement;
    const evt = new MouseEvent("mousedown");
    Object.defineProperty(evt, "target", { value: path });
    expect(stopEvent?.(evt)).toBe(false);
  });

  it("shows only the path when no handlers exist", () => {
    const { dom } = buildNodeView({ src: "./x.png" });
    const card = dom.querySelector(".image-missing-card") as HTMLElement;
    expect(card.querySelector(".image-missing-path")?.textContent).toBe(
      "./x.png",
    );
    expect(card.querySelectorAll("button")).toHaveLength(0);
  });

  it("keeps the base64 preview visible while a pending image serializes as a token", () => {
    const { dom } = buildNodeView({
      src: "data:image/png;base64,AAAA",
      "markdown-src": "flow-pending-image:img-1",
      "data-placeholder-id": "img-1",
      alt: "Pasted",
    });
    const img = dom.querySelector("img");
    expect(img?.getAttribute("src")).toBe("data:image/png;base64,AAAA");
    expect(img?.alt).toBe("Pasted");
  });
});

describe("images.css selection contract (review 7.7)", () => {
  const css = fs.readFileSync(
    path.join(__dirname, "../../../webview/extensions/images.css"),
    "utf8",
  );

  it("selected image uses the focus ring with no glow or pulse", () => {
    expect(css).toMatch(
      /img\.ProseMirror-selectednode\s*\{\s*outline: 2px solid var\(--color-focus\);\s*outline-offset: 2px;\s*\}/,
    );
    expect(css).not.toMatch(/image-select-pulse/);
    expect(css).not.toMatch(/--ui-glow/);
  });

  it("image wrapper has no vertical margins and images use radius md", () => {
    expect(css).not.toMatch(/\.image-wrapper \+ \.image-wrapper/);
    expect(css).toMatch(/\.markdown-image \{[^}]*border-radius: var\(--r-md\)/);
    expect(css).not.toMatch(/figcaption|^figure/m);
  });
});
