/**
 * @jest-environment jsdom
 *
 * Spec 136, criteria 7, 9, 10: context-menu Paste asks the host for the
 * clipboard over a typed CLIPBOARD_READ message instead of the no-op
 * `document.execCommand("paste")`.
 *
 * Contract assumed from the spec (the spec leaves the response name open):
 * request `MessageType.CLIPBOARD_READ`, reply `MessageType.CLIPBOARD_TEXT`
 * with payload `{ text: string }`. If the request carries a `requestId` the
 * reply echoes it.
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { MessageType } from "../../shared/messageTypes";
import { clipboardEntries } from "../../webview/core/contextMenuClipboard";
import type { ContextMenuEntry } from "../../webview/core/uiDomContextMenu";

const wire = (name: string): string | undefined =>
  (MessageType as Record<string, string>)[name];

type Posted = { type: string; requestId?: unknown; message?: string };

let editor: Editor;
let posted: Posted[];
let execCommand: jest.Mock;

beforeEach(() => {
  jest.useFakeTimers();
  posted = [];
  const api = { postMessage: (msg: Posted) => posted.push(msg) };
  (window as unknown as { vscode: unknown }).vscode = api;
  execCommand = jest.fn(() => false);
  (document as unknown as { execCommand: jest.Mock }).execCommand = execCommand;
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [StarterKit],
    content: "<p>hello world</p>",
  });
});

afterEach(() => {
  editor.destroy();
  document.body.innerHTML = "";
  jest.useRealTimers();
  delete (window as unknown as { vscode?: unknown }).vscode;
});

function entry(id: string): { onSelect: () => void } {
  const found = clipboardEntries(editor, {
    withPasteWithoutFormatting: true,
  }).find((e: ContextMenuEntry) => e.type === "item" && e.id === id);
  if (!found || found.type !== "item") throw new Error(`no entry ${id}`);
  return found as unknown as { onSelect: () => void };
}

function readRequests(): Posted[] {
  return posted.filter((m) => m.type === wire("CLIPBOARD_READ"));
}

/** Delivers the host reply the way the extension host would. */
async function hostReplies(text: string): Promise<void> {
  const request = readRequests()[0];
  window.dispatchEvent(
    new MessageEvent("message", {
      data: {
        type: wire("CLIPBOARD_TEXT"),
        text,
        ...(request?.requestId !== undefined
          ? { requestId: request.requestId }
          : {}),
      },
    }),
  );
  await jest.advanceTimersByTimeAsync(0);
}

function selectWorld(): void {
  editor.commands.setTextSelection({ from: 7, to: 12 });
}

describe("message contract", () => {
  it("declares the CLIPBOARD_READ request and its reply", () => {
    expect(wire("CLIPBOARD_READ")).toEqual(expect.any(String));
    expect(wire("CLIPBOARD_TEXT")).toEqual(expect.any(String));
    expect(wire("CLIPBOARD_READ")).not.toBe(wire("CLIPBOARD_TEXT"));
  });
});

describe("Paste menu item", () => {
  it("sends exactly one CLIPBOARD_READ and never calls execCommand('paste')", () => {
    entry("clipboard.paste").onSelect();
    expect(readRequests()).toHaveLength(1);
    expect(execCommand).not.toHaveBeenCalledWith("paste");
  });

  it("inserts the host clipboard text, replacing the selection", async () => {
    selectWorld();
    entry("clipboard.paste").onSelect();
    await hostReplies("there");
    expect(editor.getText()).toBe("hello there");
  });

  it("inserts the text literally, as plain text", async () => {
    selectWorld();
    entry("clipboard.paste").onSelect();
    await hostReplies("<b>x</b>");
    expect(editor.getText()).toBe("hello <b>x</b>");
  });

  describe("copied file paths", () => {
    const resolveRequests = () =>
      posted.filter((m) => m.type === MessageType.RESOLVE_PASTED_PATHS);

    async function hostResolves(links: unknown[]): Promise<void> {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: MessageType.PASTED_PATHS_RESOLVED,
            requestId: resolveRequests()[0]?.requestId,
            links,
          },
        }),
      );
      await jest.advanceTimersByTimeAsync(0);
    }

    it("inserts a link when the host resolves the pasted path to a file", async () => {
      selectWorld();
      entry("clipboard.paste").onSelect();
      await hostReplies("docs/Report.pdf");
      expect(resolveRequests()).toHaveLength(1);
      await hostResolves([
        { relativePath: "./docs/Report.pdf", text: "Report (.pdf)" },
      ]);
      expect(editor.getHTML()).toMatch(
        /<a [^>]*href="\.\/docs\/Report\.pdf"[^>]*>Report \(\.pdf\)<\/a>/,
      );
    });

    it("inserts the text as typed when the path is not a file", async () => {
      selectWorld();
      entry("clipboard.paste").onSelect();
      await hostReplies("docs/missing.md");
      await hostResolves([null]);
      expect(editor.getText()).toBe("hello docs/missing.md");
    });

    it("does not look up ordinary text", async () => {
      selectWorld();
      entry("clipboard.paste").onSelect();
      await hostReplies("there");
      expect(resolveRequests()).toHaveLength(0);
    });
  });

  it("inserts nothing when the clipboard is empty", async () => {
    selectWorld();
    entry("clipboard.paste").onSelect();
    await hostReplies("");
    expect(editor.getText()).toBe("hello world");
  });

  it("shows the error feedback and leaves the document alone when the host never replies", async () => {
    selectWorld();
    entry("clipboard.paste").onSelect();
    await jest.advanceTimersByTimeAsync(60_000);
    expect(editor.getText()).toBe("hello world");
    expect(posted.some((m) => m.type === MessageType.SHOW_ERROR)).toBe(true);
  });

  it("ignores a late reply after the timeout", async () => {
    selectWorld();
    entry("clipboard.paste").onSelect();
    await jest.advanceTimersByTimeAsync(60_000);
    await hostReplies("late");
    expect(editor.getText()).toBe("hello world");
  });
});

describe("Paste without formatting", () => {
  it("still reads through navigator.clipboard and inserts the text", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { readText: jest.fn(() => Promise.resolve("plain")) },
    });
    selectWorld();
    entry("clipboard.pastePlain").onSelect();
    await jest.advanceTimersByTimeAsync(0);
    expect(editor.getText()).toBe("hello plain");
    expect(readRequests()).toHaveLength(0);
  });
});
