/** @jest-environment jsdom */
import {
  ensureGraphEngine,
  graphEngineUri,
  loadedGraphEngine,
  resetGraphEngineLoaderForTest,
} from "../../../webview/graph-panel/graphEngineLoader";
import type { Graph2DEngineFactory } from "../../../webview/graph-panel/foam/lib/graph-2d-engine-contract";

type GraphWindow = Window & {
  FLOW_GRAPH_INIT?: { engineUri?: string };
  FLOW_GRAPH_ENGINE?: Graph2DEngineFactory;
};

const graphWindow = window as GraphWindow;
const factory = jest.fn() as unknown as Graph2DEngineFactory;

function captureScripts(): {
  scripts: HTMLScriptElement[];
  restore: () => void;
} {
  const scripts: HTMLScriptElement[] = [];
  const spy = jest
    .spyOn(document.head, "appendChild")
    .mockImplementation((node: Node) => {
      scripts.push(node as HTMLScriptElement);
      return node;
    });
  return { scripts, restore: () => spy.mockRestore() };
}

describe("graph engine loader", () => {
  beforeEach(() => {
    resetGraphEngineLoaderForTest();
    delete graphWindow.FLOW_GRAPH_ENGINE;
    delete graphWindow.FLOW_GRAPH_INIT;
  });

  it("rejects when no URI or loaded factory exists", async () => {
    expect(graphEngineUri()).toBeUndefined();
    expect(loadedGraphEngine()).toBeUndefined();
    await expect(ensureGraphEngine()).rejects.toThrow(
      "The 2D graph engine URI was not provided.",
    );
  });

  it("resolves the existing global without injecting a script", async () => {
    graphWindow.FLOW_GRAPH_ENGINE = factory;
    const capture = captureScripts();
    try {
      await expect(ensureGraphEngine()).resolves.toBe(factory);
      expect(capture.scripts).toEqual([]);
    } finally {
      capture.restore();
    }
  });

  it("injects one nonce-bearing engine script for concurrent callers", async () => {
    graphWindow.FLOW_GRAPH_INIT = {
      engineUri: "vscode-webview://dist/graph-engine.js?v=build",
    };
    const nonceHost = document.createElement("script");
    nonceHost.nonce = "nonce-221";
    document.head.appendChild(nonceHost);
    const capture = captureScripts();
    try {
      const first = ensureGraphEngine();
      const second = ensureGraphEngine();
      expect(second).toBe(first);
      expect(capture.scripts).toHaveLength(1);
      const script = capture.scripts[0];
      expect(script.src).toContain("graph-engine.js?v=build");
      expect(script.nonce || script.getAttribute("nonce")).toBe("nonce-221");
      expect(script.async).toBe(true);

      graphWindow.FLOW_GRAPH_ENGINE = factory;
      script.onload?.(new Event("load"));
      await expect(first).resolves.toBe(factory);
      expect(capture.scripts).toHaveLength(1);
    } finally {
      capture.restore();
      nonceHost.remove();
    }
  });

  it("forgets a failed load so retry injects a fresh script", async () => {
    graphWindow.FLOW_GRAPH_INIT = {
      engineUri: "vscode-webview://dist/graph-engine.js?v=build",
    };
    const capture = captureScripts();
    try {
      const first = ensureGraphEngine();
      capture.scripts[0].onerror?.(new Event("error"));
      await expect(first).rejects.toThrow(
        "The 2D graph engine could not be loaded.",
      );

      const retry = ensureGraphEngine();
      expect(retry).not.toBe(first);
      expect(capture.scripts).toHaveLength(2);
      graphWindow.FLOW_GRAPH_ENGINE = factory;
      capture.scripts[1].onload?.(new Event("load"));
      await expect(retry).resolves.toBe(factory);
    } finally {
      capture.restore();
    }
  });

  it("rejects when the script loads without publishing the factory", async () => {
    graphWindow.FLOW_GRAPH_INIT = {
      engineUri: "vscode-webview://dist/graph-engine.js?v=build",
    };
    const capture = captureScripts();
    try {
      const loading = ensureGraphEngine();
      capture.scripts[0].onload?.(new Event("load"));
      await expect(loading).rejects.toThrow(
        "The 2D graph engine did not start.",
      );
    } finally {
      capture.restore();
    }
  });
});
