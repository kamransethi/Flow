/**
 * @jest-environment jsdom
 *
 * Regression test: FRONTMATTER_SAVE_OVERRIDE's "save-anyway" branch used to
 * post `{ type: MessageType.UPDATE, ... }` back to the host — but UPDATE is
 * typed exclusively as host→webview (HostToWebviewPayloadMap) and has no
 * incoming handler registered anywhere on the extension host. The "Save
 * Anyway" recovery button therefore silently did nothing: no edit was ever
 * applied to the document. Found by widening harness/checks/lint-message-contracts.js
 * to check every message the webview actually posts, not just the typed
 * WebviewToHostPayloadMap ones.
 *
 * The fix posts MessageType.EDIT instead — the correct webview→host type for
 * "apply this content to the document" (handleEdit in editSaveHandler.ts,
 * router.register(MessageType.EDIT, ...)).
 */

import { setupMessageHandler } from "../../../webview/core/messageHandler";
import { MessageType } from "../../../shared/messageTypes";
import type { MessageHandlerDeps } from "../../../webview/core/messageHandler";

function makeDeps(postMessage = jest.fn()): MessageHandlerDeps {
  return {
    getEditor: () => ({ getMarkdown: () => "# forced save\n" }) as never,
    isDomReady: () => true,
    vscode: {
      postMessage,
      getState: jest.fn(),
      setState: jest.fn(),
    },
    applyWebviewSettings: jest.fn(),
    initializeEditor: jest.fn(),
    updateEditorContent: jest.fn(),
    setDocDirty: jest.fn(),
    setFileModifiedTime: jest.fn(),
    setPendingInitialContent: jest.fn(),
    getCompressTables: () => false,
    getTrimBlankLines: () => false,
    getCurrentFrontmatter: () => null,
    getTocPaneController: () => null,
    setPendingNavigationReferences: jest.fn(),
    setPendingNavigationSearchResults: jest.fn(),
    setPendingNavigationStatusMessage: jest.fn(),
    applyNavigationPayloadToPane: jest.fn(),
    addKnownCommit: jest.fn(),
    getKnownCommit: () => undefined,
  };
}

describe("FRONTMATTER_SAVE_OVERRIDE — save-anyway", () => {
  let cleanup: () => void;

  afterEach(() => {
    cleanup?.();
  });

  it("posts MessageType.EDIT (not UPDATE) so the host actually applies the edit", () => {
    const postMessage = jest.fn();
    cleanup = setupMessageHandler(makeDeps(postMessage));

    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.FRONTMATTER_SAVE_OVERRIDE,
          override: "save-anyway",
        },
      }),
    );

    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.EDIT,
        content: "# forced save\n",
      }),
    );
    expect(postMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: MessageType.UPDATE }),
    );
  });

  it("sends no EDIT and shows an error when a block cannot be serialized (spec 135)", () => {
    const postMessage = jest.fn();
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const deps = makeDeps(postMessage);
    deps.getEditor = () =>
      ({
        getJSON: () => ({
          type: "doc",
          content: [
            { type: "heading", content: [{ type: "text", text: "x" }] },
          ],
        }),
        markdown: {
          serialize: () => {
            throw new Error("boom");
          },
        },
      }) as never;
    cleanup = setupMessageHandler(deps);

    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.FRONTMATTER_SAVE_OVERRIDE,
          override: "save-anyway",
        },
      }),
    );
    errorSpy.mockRestore();

    expect(postMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: MessageType.EDIT }),
    );
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.SHOW_ERROR,
        message: expect.stringMatching(/heading block/),
      }),
    );
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.SAVE_BLOCKED,
      blockType: "heading",
    });
  });

  it("posts READY on return-to-fix", () => {
    const postMessage = jest.fn();
    cleanup = setupMessageHandler(makeDeps(postMessage));

    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.FRONTMATTER_SAVE_OVERRIDE,
          override: "return-to-fix",
        },
      }),
    );

    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: MessageType.READY }),
    );
  });
});
