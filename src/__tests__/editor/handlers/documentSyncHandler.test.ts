/**
 * Tests for documentSyncHandler.ts — covers the DocumentSync class.
 *
 * DocumentSync is not a message-router handler; it's a class used by
 * MarkdownEditorProvider.  Tests drive the public API directly.
 */

import * as vscode from "vscode";
import { DocumentSync } from "../../../editor/handlers/documentSyncHandler";
import { MessageType } from "../../../shared/messageTypes";

beforeEach(() => jest.clearAllMocks());

function makeDoc(content: string, scheme = "file") {
  return {
    uri: {
      toString: () => `${scheme}:///workspace/test.md`,
      scheme,
      fsPath: "/workspace/test.md",
    } as any,
    getText: jest.fn(() => content),
    lineCount: content.split("\n").length,
    positionAt: jest.fn((offset: number) => ({ line: 0, character: offset })),
  } as any;
}

function makeWebview() {
  const sent: unknown[] = [];
  const postMessage = jest.fn((msg: unknown) => sent.push(msg));
  return { postMessage, sent } as any;
}

// ── applyEdit ─────────────────────────────────────────────────────────────────

describe("DocumentSync.applyEdit", () => {
  it("returns true immediately when content is unchanged", async () => {
    const sync = new DocumentSync(() => ({}));
    const doc = makeDoc("# Same content");

    const result = await sync.applyEdit("# Same content", doc);

    expect(result).toBe(true);
    expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
  });

  it("calls workspace.applyEdit when content differs", async () => {
    (vscode.workspace.applyEdit as jest.Mock).mockResolvedValue(true);
    const sync = new DocumentSync(() => ({}));
    const doc = makeDoc("# Old content");

    const result = await sync.applyEdit("# New content", doc);

    expect(result).toBe(true);
    expect(vscode.workspace.applyEdit).toHaveBeenCalled();
  });

  it("shows an error and returns false when applyEdit fails", async () => {
    (vscode.workspace.applyEdit as jest.Mock).mockResolvedValue(false);
    const sync = new DocumentSync(() => ({}));
    const doc = makeDoc("# Old");

    const result = await sync.applyEdit("# Changed", doc);

    expect(result).toBe(false);
    expect(vscode.window.showErrorMessage).toHaveBeenCalled();
  });

  it("shows an error and returns false when applyEdit throws", async () => {
    (vscode.workspace.applyEdit as jest.Mock).mockRejectedValue(
      new Error("disk full"),
    );
    const sync = new DocumentSync(() => ({}));
    const doc = makeDoc("# Old");

    const result = await sync.applyEdit("# Changed", doc);

    expect(result).toBe(false);
    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      expect.stringContaining("disk full"),
    );
  });
});

// ── updateWebview ─────────────────────────────────────────────────────────────

/** UPDATE messages only: a REVIEW_SOURCE precedes each (spec 153 B1). */
const updates = (webview: { postMessage: jest.Mock }) =>
  webview.postMessage.mock.calls.filter(
    ([m]) => (m as { type?: string }).type === MessageType.UPDATE,
  );

describe("DocumentSync.updateWebview", () => {
  it("sends an UPDATE message with document content", async () => {
    jest
      .spyOn(vscode.workspace.fs as any, "stat")
      .mockResolvedValue({ mtime: 1000, size: 42 });

    const sync = new DocumentSync(() => ({ skipWarning: false }));
    const doc = makeDoc("# Hello world");
    const webview = makeWebview();

    await sync.updateWebview(doc, webview);

    expect(webview.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.UPDATE,
        content: "# Hello world",
      }),
    );
  });

  it("sends the document name and workspace subtitle", async () => {
    jest
      .spyOn(vscode.workspace.fs as any, "stat")
      .mockResolvedValue({ mtime: 1000, size: 42 });
    (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValueOnce({
      uri: { fsPath: "/workspace/payments-project" },
      name: "payments-project",
    });
    const sync = new DocumentSync(() => ({}));
    const doc = {
      ...makeDoc("# Docs"),
      uri: {
        toString: () => "file:///workspace/payments-project/docs/note.md",
        scheme: "file",
        fsPath: "/workspace/payments-project/docs/note.md",
      },
    } as any;
    const webview = makeWebview();

    await sync.updateWebview(doc, webview);

    expect(updates(webview)[0]?.[0]).toEqual(
      expect.objectContaining({
        documentName: "note.md",
        documentSubtitle: "payments-project / docs",
      }),
    );
  });

  it("skips the update when content has not changed since last send", async () => {
    jest
      .spyOn(vscode.workspace.fs as any, "stat")
      .mockResolvedValue({ mtime: 1000, size: 42 });

    const sync = new DocumentSync(() => ({}));
    const doc = makeDoc("# Same");
    const webview = makeWebview();

    await sync.updateWebview(doc, webview);
    await sync.updateWebview(doc, webview); // second call with same content

    expect(updates(webview)).toHaveLength(1);
  });

  it("force=true bypasses the same-content guard", async () => {
    jest
      .spyOn(vscode.workspace.fs as any, "stat")
      .mockResolvedValue({ mtime: 1000, size: 42 });

    const sync = new DocumentSync(() => ({}));
    const doc = makeDoc("# Same");
    const webview = makeWebview();

    await sync.updateWebview(doc, webview);
    await sync.updateWebview(doc, webview, true); // force

    expect(updates(webview)).toHaveLength(2);
  });
});

// ── enqueueEdit ───────────────────────────────────────────────────────────────

describe("DocumentSync.enqueueEdit", () => {
  it("serialises concurrent edits for the same document URI", async () => {
    const sync = new DocumentSync(() => ({}));
    const results: number[] = [];

    const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

    const first = sync.enqueueEdit("file:///a.md", async () => {
      await delay(10);
      results.push(1);
    });
    const second = sync.enqueueEdit("file:///a.md", async () => {
      results.push(2);
    });

    await Promise.all([first, second]);

    // Edits must be applied in order
    expect(results).toEqual([1, 2]);
  });
});

// ── cleanup ───────────────────────────────────────────────────────────────────

describe("DocumentSync.cleanup", () => {
  it("removes tracking state for the document without throwing", () => {
    const sync = new DocumentSync(() => ({}));
    // Call cleanup for a URI that was never tracked — should not throw
    expect(() => sync.cleanup("file:///nonexistent.md")).not.toThrow();
  });
});

// ── markDirty (spec 135 AC6) ─────────────────────────────────────────────────

describe("DocumentSync.markDirty", () => {
  it("does nothing when the document is already dirty", async () => {
    const sync = new DocumentSync(() => ({}));
    const doc = { ...makeDoc("# A"), isDirty: true };

    expect(await sync.markDirty(doc)).toBe(true);
    expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
  });

  it("inserts and removes one character so the text ends up unchanged", async () => {
    let text = "# A";
    const doc = {
      ...makeDoc(text),
      isDirty: false,
      getText: jest.fn(() => text),
    };
    (vscode.workspace.applyEdit as jest.Mock).mockImplementation(
      async (edit: vscode.WorkspaceEdit) => {
        const { range, text: insert } = (
          edit as unknown as {
            replaces: Array<{
              range: {
                start: { character: number };
                end: { character: number };
              };
              text: string;
            }>;
          }
        ).replaces[0];
        text =
          text.slice(0, range.start.character) +
          insert +
          text.slice(range.end.character);
        doc.isDirty = true;
        return true;
      },
    );
    const sync = new DocumentSync(() => ({}));
    const webview = makeWebview();

    expect(await sync.markDirty(doc)).toBe(true);
    expect(vscode.workspace.applyEdit).toHaveBeenCalledTimes(2);
    expect(text).toBe("# A");
    // Neither step is echoed back to the webview as an external change.
    await sync.updateWebview(doc, webview);
    expect(webview.postMessage).not.toHaveBeenCalled();
  });

  it("returns false when VS Code refuses the edit", async () => {
    (vscode.workspace.applyEdit as jest.Mock).mockResolvedValue(false);
    const sync = new DocumentSync(() => ({}));
    const doc = { ...makeDoc("# A"), isDirty: false };

    expect(await sync.markDirty(doc)).toBe(false);
    expect(vscode.workspace.applyEdit).toHaveBeenCalledTimes(1);
  });
});
