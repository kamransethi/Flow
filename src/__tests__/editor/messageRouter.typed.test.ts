import * as vscode from "vscode";
import {
  createMessageRouter,
  postToWebview,
  type HandlerContext,
} from "../../editor/messageRouter";
import { MessageType } from "../../shared/messageTypes";
import { getOutputChannel } from "../../core/logger";

const ctx = {
  webview: { postMessage: jest.fn() },
} as unknown as HandlerContext;

describe("MessageRouter — typed registration", () => {
  it("delivers a typed payload to a handler registered by message type", () => {
    const router = createMessageRouter();
    const seen: string[] = [];
    router.register(MessageType.OPEN_WIKILINK, (message) => {
      // `identifier` is typed from WebviewToHostPayloadMap — no cast.
      seen.push(message.identifier);
    });

    router.route({ type: MessageType.OPEN_WIKILINK, identifier: "alpha" }, ctx);

    expect(seen).toEqual(["alpha"]);
  });

  it("rejects payload fields the message type does not declare (compile time)", () => {
    const router = createMessageRouter();
    router.register(MessageType.OPEN_WIKILINK, (message) => {
      // @ts-expect-error — OPEN_WIKILINK has no `path` field.
      void message.path;
    });
    expect(true).toBe(true);
  });

  it("logs a failing handler through the shared logger instead of swallowing it", async () => {
    const router = createMessageRouter();
    router.register(MessageType.OPEN_WIKILINK, async () => {
      throw new Error("boom");
    });

    router.route({ type: MessageType.OPEN_WIKILINK, identifier: "x" }, ctx);
    await new Promise((r) => setTimeout(r, 0));

    expect(getOutputChannel().appendLine).toHaveBeenCalledWith(
      expect.stringContaining('handler for "openWikilink" failed: boom'),
    );
  });
});

describe("postToWebview", () => {
  it("posts a typed host→webview message", () => {
    const webview = { postMessage: jest.fn() } as unknown as vscode.Webview;
    postToWebview(webview, MessageType.NAVIGATE_TO_HEADING, { pos: 12 });
    expect(webview.postMessage).toHaveBeenCalledWith({
      type: MessageType.NAVIGATE_TO_HEADING,
      pos: 12,
    });
  });

  it("rejects a payload that does not match the type (compile time)", () => {
    const webview = { postMessage: jest.fn() } as unknown as vscode.Webview;
    // @ts-expect-error — NAVIGATE_TO_HEADING's payload is { pos: number }.
    postToWebview(webview, MessageType.NAVIGATE_TO_HEADING, { slug: "x" });
    expect(webview.postMessage).toHaveBeenCalled();
  });
});
