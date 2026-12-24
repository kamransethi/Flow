/**
 * Export always uses the light Mermaid theme: a mermaid block captured while
 * the editor is dark (and the colour scheme is not `default`) is re-rendered
 * with the built-in light theme, not rasterised from the on-screen SVG.
 */
import mermaid from "mermaid";
import type { Editor } from "@tiptap/core";
import "../../../webview/extensions/mermaid";
import { collectDocumentPayload } from "../../../webview/utils/exportContent";

const render = jest.mocked(mermaid.render);
const initialize = jest.mocked(mermaid.initialize);

const rasterised: string[] = [];

class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(value: string) {
    rasterised.push(decodeURIComponent(value));
    queueMicrotask(() => this.onload?.());
  }
}

function makeEditor(domNode: HTMLElement): Editor {
  const mermaidNode = {
    type: { name: "mermaid" },
    attrs: {},
    textContent: "gantt\nexcludes weekends",
  };
  return {
    getJSON: () => ({ type: "doc", content: [] }),
    state: {
      doc: {
        descendants: (cb: (n: typeof mermaidNode, pos: number) => boolean) => {
          cb(mermaidNode, 0);
        },
      },
    },
    view: { nodeDOM: () => domNode },
  } as unknown as Editor;
}

describe("collectDocumentPayload mermaid capture", () => {
  const realImage = global.Image;
  beforeEach(() => {
    rasterised.length = 0;
    global.Image = FakeImage as unknown as typeof Image;
    jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      scale: jest.fn(),
      fillRect: jest.fn(),
      drawImage: jest.fn(),
    } as unknown as CanvasRenderingContext2D);
    jest
      .spyOn(HTMLCanvasElement.prototype, "toDataURL")
      .mockReturnValue("data:image/png;base64,AAAA");
    document.documentElement.setAttribute("data-theme", "dark");
    document.documentElement.dataset.mermaidColorScheme = "flow";
  });
  afterEach(() => {
    global.Image = realImage;
    jest.restoreAllMocks();
  });

  it("captures a light-theme SVG even though the editor is dark", async () => {
    render.mockImplementation(async () => {
      const calls = initialize.mock.calls;
      const theme = (calls[calls.length - 1][0] as { theme: string }).theme;
      return {
        svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><desc>theme-${theme}</desc></svg>`,
        diagramType: "gantt",
      };
    });
    const domNode = document.createElement("div");
    domNode.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><desc>on-screen-dark</desc></svg>';

    const payload = await collectDocumentPayload(
      makeEditor(domNode),
      "pdf",
      "/doc.md",
    );

    expect(payload.assets).toHaveLength(1);
    expect(payload.assets[0].pngDataUrl).toBe("data:image/png;base64,AAAA");
    expect(rasterised).toHaveLength(1);
    expect(rasterised[0]).toContain("theme-default");
    expect(rasterised[0]).not.toContain("on-screen-dark");
  });
});
