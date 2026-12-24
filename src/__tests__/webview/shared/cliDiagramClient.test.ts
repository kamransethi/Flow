/** @jest-environment jsdom */
import { MessageType } from "../../../shared/messageTypes";
import {
  openCliDiagramDocs,
  requestCliDiagramRender,
} from "../../../webview/shared/cliDiagramClient";

const postMessage = jest.fn();

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  (window as unknown as { vscode: { postMessage: jest.Mock } }).vscode = {
    postMessage,
  };
});

afterEach(() => {
  jest.useRealTimers();
});

function lastRequestId(): string {
  const call = postMessage.mock.calls.at(-1)?.[0] as { requestId: string };
  return call.requestId;
}

function postMessageFromHost(data: Record<string, unknown>): void {
  window.dispatchEvent(new MessageEvent("message", { data }));
}

describe("cliDiagramClient render requests", () => {
  it("resolves a render reply correlated by requestId", async () => {
    const pending = requestCliDiagramRender("d2", "a -> b", {
      recheck: true,
    });
    const sent = postMessage.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(sent).toMatchObject({
      type: MessageType.CLI_DIAGRAM_RENDER,
      formatId: "d2",
      source: "a -> b",
      recheck: true,
    });
    const requestId = lastRequestId();
    postMessageFromHost({
      type: MessageType.CLI_DIAGRAM_RENDERED,
      requestId,
      result: { ok: true, svg: "<svg/>" },
    });
    await expect(pending).resolves.toEqual({ ok: true, svg: "<svg/>" });
  });

  it("ignores replies for another request", async () => {
    const pending = requestCliDiagramRender("d2", "a -> b");
    postMessageFromHost({
      type: MessageType.CLI_DIAGRAM_RENDERED,
      requestId: "other",
      result: { ok: true, svg: "<svg/>" },
    });
    const requestId = lastRequestId();
    postMessageFromHost({
      type: MessageType.CLI_DIAGRAM_RENDERED,
      requestId,
      result: { ok: false, error: { reason: "nope" } },
    });
    await expect(pending).resolves.toMatchObject({
      ok: false,
      error: { reason: "nope" },
    });
  });

  it("fails after a minute of silence from the host", async () => {
    const pending = requestCliDiagramRender("d2", "a -> b");
    jest.advanceTimersByTime(60_000);
    await expect(pending).resolves.toMatchObject({
      ok: false,
      error: {
        code: "render-failed",
        reason: "Rendering timed out.",
        formatId: "d2",
      },
    });
  });

  it("posts an open-docs request for the format", () => {
    openCliDiagramDocs("dot");
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.CLI_DIAGRAM_OPEN_DOCS,
      formatId: "dot",
    });
  });
});
