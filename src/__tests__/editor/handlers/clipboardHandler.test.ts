/**
 * Spec 136, criterion 8: the host answers CLIPBOARD_READ with the text from
 * `vscode.env.clipboard.readText()`.
 *
 * Contract assumed from the spec: `src/editor/handlers/clipboardHandler.ts`
 * exports `plugin: HostPlugin`, registered in `handlers/index.ts`; the reply
 * is `MessageType.CLIPBOARD_TEXT` with `{ text }`, echoing any `requestId`.
 */
import * as vscode from "vscode";
import { MessageType } from "../../../shared/messageTypes";
import { ALL_HANDLER_PLUGINS } from "../../../editor/handlers";
import type { HostPlugin } from "../../../editor/hostPlugin";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

const wire = (name: string): string | undefined =>
  (MessageType as Record<string, string>)[name];

const readText = vscode.env.clipboard.readText as jest.Mock;

function loadPlugin(): HostPlugin {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("../../../editor/handlers/clipboardHandler").plugin;
}

function register() {
  const router = makeRouter();
  loadPlugin().register(router as never, {} as never);
  return router;
}

beforeEach(() => jest.clearAllMocks());

describe("clipboard handler plugin", () => {
  it("registers CLIPBOARD_READ and is part of the plugin barrel", () => {
    expect(wire("CLIPBOARD_READ")).toEqual(expect.any(String));
    const router = register();
    expect(router.handlers.has(wire("CLIPBOARD_READ") as string)).toBe(true);
    expect(ALL_HANDLER_PLUGINS).toContain(loadPlugin());
  });
});

describe("CLIPBOARD_READ", () => {
  async function read(requestId?: string) {
    const router = register();
    const ctx = buildTestContext();
    await router.dispatch(
      wire("CLIPBOARD_READ") as string,
      {
        type: wire("CLIPBOARD_READ"),
        ...(requestId ? { requestId } : {}),
      },
      ctx,
    );
    return ctx;
  }

  it("replies with the clipboard text", async () => {
    readText.mockResolvedValueOnce("from the clipboard");
    const ctx = await read();
    expect(readText).toHaveBeenCalledTimes(1);
    expect(ctx.sent).toEqual([
      expect.objectContaining({
        type: wire("CLIPBOARD_TEXT"),
        text: "from the clipboard",
      }),
    ]);
  });

  it("echoes the request id so the webview can match the reply", async () => {
    readText.mockResolvedValueOnce("x");
    const ctx = await read("req-1");
    expect(ctx.sent).toEqual([
      expect.objectContaining({
        type: wire("CLIPBOARD_TEXT"),
        requestId: "req-1",
      }),
    ]);
  });

  it("replies with an empty string for an empty clipboard", async () => {
    readText.mockResolvedValueOnce("");
    const ctx = await read();
    expect(ctx.sent).toEqual([
      expect.objectContaining({ type: wire("CLIPBOARD_TEXT"), text: "" }),
    ]);
  });

  it("does not reject or send clipboard text when the read throws", async () => {
    readText.mockRejectedValueOnce(new Error("denied"));
    const ctx = await read();
    const texts = (ctx.sent as Array<{ type: string; text?: string }>).filter(
      (m) => m.type === wire("CLIPBOARD_TEXT") && m.text,
    );
    expect(texts).toEqual([]);
    // The failure is reported: an error reply or a SHOW_ERROR.
    expect(
      (ctx.sent as Array<{ type: string; error?: unknown }>).some(
        (m) => m.type === MessageType.SHOW_ERROR || m.error !== undefined,
      ),
    ).toBe(true);
  });
});
