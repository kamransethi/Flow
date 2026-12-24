/**
 * @jest-environment jsdom
 *
 * Spec 136, criteria 11-12: fileCache asks the host for the workspace files
 * with the typed message, so a host that answers resolves the refresh early.
 */
import * as fs from "fs";
import * as path from "path";
import { MessageType } from "../../shared/messageTypes";

type FileCacheModule = typeof import("../../webview/utils/fileCache");

function load(): FileCacheModule["fileCache"] {
  jest.resetModules();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (require("../../webview/utils/fileCache") as FileCacheModule)
    .fileCache;
}

const posted: Array<{ type: string }> = [];
/** Host behaviour a test can swap; both API entry points share it. */
let onPost: (msg: { type: string }) => void = () => {};
const globalObj = globalThis as unknown as { acquireVsCodeApi?: unknown };
const originalAcquire = globalObj.acquireVsCodeApi;

beforeEach(() => {
  // queueMicrotask must stay real: the simulated host replies through it.
  jest.useFakeTimers({ doNotFake: ["queueMicrotask"] });
  posted.length = 0;
  onPost = () => {};
  // The webview reads either window.vscode (postTypedMessage) or the object
  // acquireVsCodeApi returned (getVscodeApi); route both to one recorder.
  const api = {
    postMessage: (msg: { type: string }) => {
      posted.push(msg);
      onPost(msg);
    },
  };
  globalObj.acquireVsCodeApi = () => api;
  (window as unknown as { vscode: unknown }).vscode = api;
});

afterEach(() => {
  jest.useRealTimers();
  delete (window as unknown as { vscode?: unknown }).vscode;
  globalObj.acquireVsCodeApi = originalAcquire;
});

describe("fileCache.requestRefresh", () => {
  it("posts the typed getWorkspaceFiles message", () => {
    const cache = load();
    void cache.requestRefresh();
    expect(MessageType.GET_WORKSPACE_FILES).toBe("getWorkspaceFiles");
    expect(posted).toEqual([{ type: "getWorkspaceFiles" }]);
  });

  it("resolves before the 500 ms timeout when the host answers", async () => {
    const cache = load();
    onPost = (msg) => {
      // The host replies to the wire value only.
      if (msg.type === MessageType.GET_WORKSPACE_FILES) {
        queueMicrotask(() =>
          cache.setFiles([{ filename: "a.md", path: "a.md" }]),
        );
      }
    };
    let resolved = false;
    void cache.requestRefresh().then(() => {
      resolved = true;
    });
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(resolved).toBe(true);
    expect(cache.getAll()).toHaveLength(1);
  });

  it("still resolves after the timeout when the host stays silent", async () => {
    const cache = load();
    const done = cache.requestRefresh();
    jest.advanceTimersByTime(500);
    await expect(done).resolves.toBeUndefined();
  });
});

describe("fileCache source", () => {
  it("has no raw `type:` string literal", () => {
    const source = fs.readFileSync(
      path.join(__dirname, "../../webview/utils/fileCache.ts"),
      "utf8",
    );
    expect(source.match(/type:\s*["'`][^"'`]*["'`]/g) ?? []).toEqual([]);
  });
});
