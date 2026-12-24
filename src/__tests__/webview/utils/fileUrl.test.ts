/**
 * Tests for webview/utils/fileUrl.ts — requestFileUrl / resolveFileUrlRequest.
 */

import {
  requestFileUrl,
  resolveFileUrlRequest,
} from "../../../webview/utils/fileUrl";
import { MessageType } from "../../../shared/messageTypes";

function makeMockVscode() {
  const messages: Array<Record<string, unknown>> = [];
  return {
    postMessage: jest.fn((msg: unknown) =>
      messages.push(msg as Record<string, unknown>),
    ),
    messages,
  };
}

describe("requestFileUrl / resolveFileUrlRequest", () => {
  it("resolves with the url once the matching FILE_URL_READY arrives", async () => {
    const vscode = makeMockVscode();
    const promise = requestFileUrl(vscode);

    const sent = vscode.messages[0];
    expect(sent.type).toBe(MessageType.GET_FILE_URL);
    expect(typeof sent.requestId).toBe("string");

    const consumed = resolveFileUrlRequest({
      requestId: sent.requestId as string,
      url: "https://github.com/org/repo/blob/main/file.md",
    });
    expect(consumed).toBe(true);

    await expect(promise).resolves.toEqual({
      url: "https://github.com/org/repo/blob/main/file.md",
      error: undefined,
    });
  });

  it("resolves with the error when the host reports one", async () => {
    const vscode = makeMockVscode();
    const promise = requestFileUrl(vscode);
    const requestId = vscode.messages[0].requestId as string;

    resolveFileUrlRequest({ requestId, error: "not a git repo" });

    await expect(promise).resolves.toEqual({
      url: undefined,
      error: "not a git repo",
    });
  });

  it("does not resolve requests for a different requestId", () => {
    const vscode = makeMockVscode();
    void requestFileUrl(vscode);

    const consumed = resolveFileUrlRequest({
      requestId: "some-other-request",
      url: "https://example.com",
    });
    expect(consumed).toBe(false);
  });

  it("distinguishes concurrent requests by requestId", async () => {
    const vscode = makeMockVscode();
    const p1 = requestFileUrl(vscode);
    const p2 = requestFileUrl(vscode);

    const [id1, id2] = vscode.messages.map((m) => m.requestId as string);
    expect(id1).not.toBe(id2);

    resolveFileUrlRequest({ requestId: id2, url: "second" });
    resolveFileUrlRequest({ requestId: id1, url: "first" });

    await expect(p1).resolves.toEqual({ url: "first", error: undefined });
    await expect(p2).resolves.toEqual({ url: "second", error: undefined });
  });

  describe("copyAndOpenFileUrl", () => {
    beforeEach(() => {
      jest.resetModules();
    });

    it("copies the url then opens it externally", async () => {
      jest.doMock("../../../webview/utils/clipboardUtils", () => ({
        copyToClipboard: jest.fn().mockResolvedValue(true),
      }));
      const mod = await import("../../../webview/utils/fileUrl");
      const vscode = makeMockVscode();
      const p = mod.copyAndOpenFileUrl(vscode);
      mod.resolveFileUrlRequest({
        requestId: vscode.messages[0].requestId as string,
        url: "https://github.com/o/r/blob/main/a.md",
      });
      await p;
      const types = vscode.messages.map((m) => m.type);
      expect(types).toContain(MessageType.SHOW_STATUS);
      expect(vscode.messages.at(-1)).toEqual({
        type: MessageType.OPEN_EXTERNAL_LINK,
        url: "https://github.com/o/r/blob/main/a.md",
      });
    });

    it("shows an error and does not open when the host reports one", async () => {
      const mod = await import("../../../webview/utils/fileUrl");
      const vscode = makeMockVscode();
      const p = mod.copyAndOpenFileUrl(vscode);
      mod.resolveFileUrlRequest({
        requestId: vscode.messages[0].requestId as string,
        error: "not a git repo",
      });
      await p;
      const types = vscode.messages.map((m) => m.type);
      expect(types).toContain(MessageType.SHOW_ERROR);
      expect(types).not.toContain(MessageType.OPEN_EXTERNAL_LINK);
    });
  });

  it("resolves with an error when no vscode API is available", async () => {
    const result = await requestFileUrl(null);
    expect(result.error).toMatch(/not available/i);
  });
});
