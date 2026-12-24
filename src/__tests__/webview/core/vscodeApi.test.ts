/**
 * Spec 105 (webview-architecture-consolidation) User Story 4:
 * `src/webview/utils/vscodeApi.ts`'s `getVscodeApi()`/`postVsCodeMessage()`
 * are the sole accessor for the VS Code webview bridge — modules should
 * read through them instead of `(window as any).vscode`/ad hoc casts.
 *
 * `_api` is captured at module load time from `acquireVsCodeApi()`, so each
 * scenario below uses `jest.isolateModules` to re-import the module under a
 * fresh global state.
 */

describe("vscodeApi", () => {
  const globalAny = globalThis as unknown as {
    acquireVsCodeApi?: () => { postMessage(msg: unknown): void };
  };
  const originalAcquire = globalAny.acquireVsCodeApi;
  const originalWindowVscode = (window as unknown as { vscode?: unknown })
    .vscode;

  afterEach(() => {
    globalAny.acquireVsCodeApi = originalAcquire;
    (window as unknown as { vscode?: unknown }).vscode = originalWindowVscode;
  });

  it("returns the acquireVsCodeApi() result when it's available", () => {
    const acquired = { postMessage: jest.fn() };
    globalAny.acquireVsCodeApi = () => acquired;
    delete (window as unknown as { vscode?: unknown }).vscode;

    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { getVscodeApi } = require("../../../webview/utils/vscodeApi");
      expect(getVscodeApi()).toBe(acquired);
    });
  });

  it("falls back to window.vscode when acquireVsCodeApi is unavailable (test environments)", () => {
    delete globalAny.acquireVsCodeApi;
    const mockVscode = { postMessage: jest.fn() };
    (window as unknown as { vscode?: unknown }).vscode = mockVscode;

    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { getVscodeApi } = require("../../../webview/utils/vscodeApi");
      expect(getVscodeApi()).toBe(mockVscode);
    });
  });

  it("returns null when neither acquireVsCodeApi nor window.vscode is available", () => {
    delete globalAny.acquireVsCodeApi;
    delete (window as unknown as { vscode?: unknown }).vscode;

    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { getVscodeApi } = require("../../../webview/utils/vscodeApi");
      expect(getVscodeApi()).toBeNull();
    });
  });

  it("postVsCodeMessage forwards to the acquired API's postMessage", () => {
    const acquired = { postMessage: jest.fn() };
    globalAny.acquireVsCodeApi = () => acquired;

    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { postVsCodeMessage } = require("../../../webview/utils/vscodeApi");
      postVsCodeMessage({ type: "test" });
      expect(acquired.postMessage).toHaveBeenCalledWith({ type: "test" });
    });
  });

  it("postVsCodeMessage is a no-op (does not throw) when no API is available", () => {
    delete globalAny.acquireVsCodeApi;
    delete (window as unknown as { vscode?: unknown }).vscode;

    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { postVsCodeMessage } = require("../../../webview/utils/vscodeApi");
      expect(() => postVsCodeMessage({ type: "test" })).not.toThrow();
    });
  });
});
