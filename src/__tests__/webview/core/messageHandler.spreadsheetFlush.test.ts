/**
 * @jest-environment jsdom
 *
 * Regression coverage for SAVED handling after external drafts moved into
 * the pre-save coordinator.
 *
 * The embedded IronCalc grid must never persist an edit on its own timer —
 * a user reported the extension silently autosaving in the background,
 * which is exactly what this wiring replaces: the document's own explicit
 * save (Cmd+S / the Save command) captures and awaits drafts before posting
 * SAVE_AND_EDIT. The later SAVED acknowledgement must only clear Markdown
 * dirty state, not trigger a second sidecar write.
 */

import { setupMessageHandler } from "../../../webview/core/messageHandler";
import { MessageType } from "../../../shared/messageTypes";
import type { MessageHandlerDeps } from "../../../webview/core/messageHandler";
function makeDeps(setDocDirty = jest.fn()): MessageHandlerDeps {
  return {
    getEditor: () => null,
    isDomReady: () => true,
    vscode: {
      postMessage: jest.fn(),
      getState: jest.fn(),
      setState: jest.fn(),
    },
    applyWebviewSettings: jest.fn(),
    initializeEditor: jest.fn(),
    updateEditorContent: jest.fn(),
    setDocDirty,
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

describe("messageHandler — SAVED acknowledges the Markdown save", () => {
  let cleanup: () => void;

  beforeEach(() => {
    jest.clearAllMocks();
    cleanup = setupMessageHandler(makeDeps());
  });

  afterEach(() => {
    cleanup();
  });

  it("clears document dirty state when the document is saved", () => {
    cleanup();
    const setDocDirty = jest.fn();
    cleanup = setupMessageHandler(makeDeps(setDocDirty));
    window.dispatchEvent(
      new MessageEvent("message", { data: { type: MessageType.SAVED } }),
    );

    expect(setDocDirty).toHaveBeenCalledWith(false);
  });
});
