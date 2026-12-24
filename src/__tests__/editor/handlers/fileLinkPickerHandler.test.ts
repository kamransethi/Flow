/**
 * Spec 173 A6: RECORD_FILE_LINK_PICK stores the picked file, workspace-
 * relative, in workspaceState recents.
 */
import * as vscode from "vscode";
import { MessageType } from "../../../shared/messageTypes";
import {
  handleRecordFileLinkPick,
  registerFileLinkPickerHandlers,
} from "../../../editor/handlers/fileLinkPickerHandler";
import { FILE_LINK_RECENTS_STATE_KEY } from "../../../services/fileLinkRecents";
import { disposeWorkspaceFileIndex } from "../../../services/workspaceFileIndex";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

function makeExtensionContext(initial?: string[]) {
  const store = new Map<string, unknown>();
  if (initial) store.set(FILE_LINK_RECENTS_STATE_KEY, initial);
  return {
    store,
    context: {
      workspaceState: {
        get: (key: string) => store.get(key),
        update: (key: string, value: unknown) => {
          store.set(key, value);
          return Promise.resolve();
        },
      },
    } as unknown as vscode.ExtensionContext,
  };
}

function docCtx(scheme = "file") {
  const uri = vscode.Uri.file("/workspace/notes/doc.md") as any;
  uri.scheme = scheme;
  return buildTestContext({
    document: {
      uri,
      getText: jest.fn(() => ""),
      languageId: "markdown",
      fileName: "/workspace/notes/doc.md",
      lineCount: 1,
      lineAt: jest.fn(),
      positionAt: jest.fn(),
    } as any,
  });
}

beforeEach(() => {
  disposeWorkspaceFileIndex();
  (vscode.workspace as any).workspaceFolders = [
    { uri: vscode.Uri.file("/workspace"), name: "ws", index: 0 },
  ];
});

afterEach(() => {
  (vscode.workspace as any).workspaceFolders = undefined;
});

describe("handleRecordFileLinkPick", () => {
  it("registers RECORD_FILE_LINK_PICK", () => {
    const router = makeRouter();
    registerFileLinkPickerHandlers(
      router as never,
      makeExtensionContext().context,
    );
    expect(router.handlers.has(MessageType.RECORD_FILE_LINK_PICK)).toBe(true);
  });

  it("stores a document-relative pick as a workspace-relative path", async () => {
    const { context, store } = makeExtensionContext(["old.md"]);
    await handleRecordFileLinkPick(
      {
        type: MessageType.RECORD_FILE_LINK_PICK,
        path: "../media/my%20pic.png#x",
      },
      docCtx(),
      context,
    );
    expect(store.get(FILE_LINK_RECENTS_STATE_KEY)).toEqual([
      "media/my pic.png",
      "old.md",
    ]);
  });

  it("ignores bad payloads, absolute paths, escapes and non-file documents", async () => {
    const { context, store } = makeExtensionContext();
    for (const bad of [
      undefined,
      "",
      5,
      "/etc/passwd",
      "../../../outside.md",
    ]) {
      await handleRecordFileLinkPick(
        { type: MessageType.RECORD_FILE_LINK_PICK, path: bad },
        docCtx(),
        context,
      );
    }
    await handleRecordFileLinkPick(
      { type: MessageType.RECORD_FILE_LINK_PICK, path: "a.md" },
      docCtx("untitled"),
      context,
    );
    expect(store.has(FILE_LINK_RECENTS_STATE_KEY)).toBe(false);
  });
});
