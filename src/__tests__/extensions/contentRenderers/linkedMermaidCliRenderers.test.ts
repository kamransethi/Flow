/** @jest-environment jsdom */

/**
 * Linked `.mmd` and CLI diagram files render through the shared embed card and
 * preserve the image-style link that pointed at them.
 */

const renderMermaidSource = jest.fn();
const mountMermaidSvg = jest.fn();
jest.mock("../../../webview/extensions/mermaid", () => ({
  renderMermaidSource: (...args: unknown[]) => renderMermaidSource(...args),
  mountMermaidSvg: (...args: unknown[]) => mountMermaidSvg(...args),
}));

const requestCliDiagramRender = jest.fn();
const openCliDiagramDocs = jest.fn();
const mountCliDiagramSvg = jest.fn();
jest.mock("../../../webview/shared/cliDiagramClient", () => ({
  requestCliDiagramRender: (...args: unknown[]) =>
    requestCliDiagramRender(...args),
  openCliDiagramDocs: (...args: unknown[]) => openCliDiagramDocs(...args),
  mountCliDiagramSvg: (...args: unknown[]) => mountCliDiagramSvg(...args),
}));

import { MessageType } from "../../../shared/messageTypes";
import {
  contentRendererRegistry,
  getRendererByExtension,
} from "../../../webview/extensions/contentRenderers";
import "../../../webview/extensions/contentRenderers/mermaidRenderer";
import "../../../webview/extensions/contentRenderers/cliDiagramRenderer";

const posted: Array<Record<string, unknown>> = [];
(window as unknown as { vscode: unknown }).vscode = {
  postMessage: (msg: Record<string, unknown>) => posted.push(msg),
};

async function flush(): Promise<void> {
  for (let i = 0; i < 6; i++) await Promise.resolve();
}

function mount(
  renderer: ReturnType<typeof contentRendererRegistry.get>,
  raw: string,
) {
  const host = document.createElement("div");
  const el = renderer!.renderPreview(
    renderer!.parseContent(raw),
    "media/file",
    { draftId: "draft-1" },
  );
  host.appendChild(el);
  document.body.appendChild(host);
  return el;
}

beforeEach(() => {
  document.body.innerHTML = "";
  posted.length = 0;
  renderMermaidSource.mockReset();
  mountMermaidSvg.mockReset();
  requestCliDiagramRender.mockReset();
  mountCliDiagramSvg.mockReset();
});

describe("linked mermaid and CLI diagram renderers", () => {
  it("maps .mmd, .d2, .dot and .gv to their renderers", () => {
    expect(getRendererByExtension(".mmd")?.format).toBe("mermaid");
    expect(getRendererByExtension(".d2")?.format).toBe("d2");
    expect(getRendererByExtension(".dot")?.format).toBe("dot");
    expect(getRendererByExtension(".gv")?.format).toBe("dot");
  });

  it("renders a .mmd file preview and opens its source", async () => {
    renderMermaidSource.mockResolvedValue({
      kind: "svg",
      svg: "<svg><g/></svg>",
    });
    const renderer = contentRendererRegistry.get("mermaid")!;
    const el = mount(renderer, "flowchart LR\n  A --> B");
    await flush();
    expect(el.dataset.embedType).toBe("mermaid");
    expect(el.dataset.state).toBe("ready");
    expect(mountMermaidSvg).toHaveBeenCalled();
    renderer.openEditor("flowchart LR", "req-1", "media/publish.mmd");
    expect(posted).toContainEqual({
      type: MessageType.OPEN_FILE_LINK,
      path: "media/publish.mmd",
    });
  });

  it("renders a .d2 file through the CLI client", async () => {
    requestCliDiagramRender.mockResolvedValue({
      ok: true,
      svg: "<svg><rect/></svg>",
    });
    const renderer = contentRendererRegistry.get("d2")!;
    const el = mount(renderer, "a -> b");
    await flush();
    expect(el.dataset.embedType).toBe("d2");
    expect(el.dataset.state).toBe("ready");
    expect(requestCliDiagramRender).toHaveBeenCalledWith("d2", "a -> b", {
      recheck: false,
    });
    expect(mountCliDiagramSvg).toHaveBeenCalled();
  });
});
