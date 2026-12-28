/** @jest-environment jsdom */
import {
  ensureMermaid,
  hasMermaidRuntime,
  loadedMermaid,
  resetMermaidLoaderForTest,
} from "../../../webview/utils/mermaidLoader";

type GlobalWithMermaid = typeof globalThis & {
  mermaid?: {
    initialize: () => void;
    parse: () => Promise<void>;
    render: () => Promise<{ svg: string }>;
  };
};

describe("mermaidLoader (spec 235 P0)", () => {
  beforeEach(() => {
    resetMermaidLoaderForTest();
    delete (globalThis as GlobalWithMermaid).mermaid;
    delete (window as Window & { FLOW_MERMAID_URI?: string }).FLOW_MERMAID_URI;
  });

  it("treats an absent URI as already usable (Jest/Playwright bundled module)", async () => {
    expect(hasMermaidRuntime()).toBe(true);
    await expect(ensureMermaid()).resolves.toBeUndefined();
  });

  it("injects mermaid.min.js with the page nonce and resolves the global", async () => {
    (window as Window & { FLOW_MERMAID_URI?: string }).FLOW_MERMAID_URI =
      "vscode-webview://dist/mermaid.min.js";
    const nonceHost = document.createElement("script");
    nonceHost.nonce = "nonce-235";
    document.head.appendChild(nonceHost);
    expect(hasMermaidRuntime()).toBe(false);

    let appended: HTMLScriptElement | null = null;
    const readAppended = (): HTMLScriptElement | null => appended;
    const spy = jest
      .spyOn(document.head, "appendChild")
      .mockImplementation((node: Node) => {
        appended = node as HTMLScriptElement;
        return node;
      });
    const promise = ensureMermaid();
    const script = readAppended();
    expect(script).not.toBeNull();
    expect(script?.src).toContain("mermaid.min.js");
    expect(script?.nonce || script?.getAttribute("nonce")).toBe("nonce-235");
    expect(script?.async).toBe(true);

    const api = {
      initialize: jest.fn(),
      parse: jest.fn().mockResolvedValue(undefined),
      render: jest.fn().mockResolvedValue({ svg: "<svg></svg>" }),
    };
    (globalThis as GlobalWithMermaid).mermaid = api;
    script?.onload?.(new Event("load"));
    await expect(promise).resolves.toBe(api);
    expect(loadedMermaid()).toBe(api);
    spy.mockRestore();
    nonceHost.remove();
  });

  it("shares one load promise and resets after a load error so retry works", async () => {
    (window as Window & { FLOW_MERMAID_URI?: string }).FLOW_MERMAID_URI =
      "vscode-webview://dist/mermaid.min.js";
    let appended: HTMLScriptElement | null = null;
    const readAppended = (): HTMLScriptElement | null => appended;
    const spy = jest
      .spyOn(document.head, "appendChild")
      .mockImplementation((node: Node) => {
        appended = node as HTMLScriptElement;
        return node;
      });
    const first = ensureMermaid();
    const second = ensureMermaid();
    expect(second).toBe(first);
    const firstScript = readAppended();
    firstScript?.onerror?.(new Event("error"));
    await expect(first).rejects.toThrow("Mermaid could not be loaded.");
    appended = null;
    const retry = ensureMermaid();
    expect(retry).not.toBe(first);
    expect(readAppended()).not.toBeNull();
    spy.mockRestore();
  });
});
