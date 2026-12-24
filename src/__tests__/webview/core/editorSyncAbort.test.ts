/** @jest-environment jsdom */

/**
 * Spec 135 AC6 (webview half): when a block serializer throws, the save is
 * aborted. No SAVE_AND_EDIT / EDIT reaches the host (so the file on disk stays
 * untouched) and the user sees exactly one error through `showError`.
 * Uses the REAL getEditorMarkdownForSync.
 */

jest.mock("../../../webview/core/pendingExternalWrites");

import { createEditorSync } from "../../../webview/core/editorSync";
import * as pendingExternalWrites from "../../../webview/core/pendingExternalWrites";
import { MessageType } from "../../../shared/messageTypes";
import { makeSyncEditor } from "../../helpers/syncSaveEditor";

function setup() {
  const { editor } = makeSyncEditor("Before\n\n# Important heading\n\nAfter", {
    throwOnBlockType: "heading",
  });
  const postMessage = jest.fn();
  const showError = jest.fn();
  const state: any = {
    editor,
    updateTimeout: null,
    compressTables: false,
    trimBlankLines: false,
    frontmatterService: { getRawYaml: () => null, getBodySeparator: () => "" },
  };
  const sync = createEditorSync(state, {
    vscode: { postMessage },
    reportIssue: jest.fn(),
    showError,
    log: jest.fn(),
  });
  return { sync, postMessage, showError };
}

const sentDocument = (postMessage: jest.Mock) =>
  postMessage.mock.calls.filter(
    ([m]) =>
      m.type === MessageType.SAVE_AND_EDIT || m.type === MessageType.EDIT,
  );

const blockedMessages = (postMessage: jest.Mock) =>
  postMessage.mock.calls
    .map(([m]) => m)
    .filter((m) => m.type === MessageType.SAVE_BLOCKED);

describe("save abort when a block serializer throws", () => {
  let errorSpy: jest.SpyInstance;
  beforeEach(() => {
    jest.clearAllMocks();
    errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    (pendingExternalWrites.flushAllPending as jest.Mock).mockResolvedValue(
      undefined,
    );
    (
      pendingExternalWrites.saveAllExternalDrafts as jest.Mock
    ).mockResolvedValue({ saved: [], failed: [] });
  });
  afterEach(() => errorSpy.mockRestore());

  it("saveDocument sends nothing to the host and shows one error", async () => {
    const { sync, postMessage, showError } = setup();
    await sync.saveDocument();
    expect(sentDocument(postMessage)).toHaveLength(0);
    expect(showError).toHaveBeenCalledTimes(1);
    expect(String(showError.mock.calls[0][1]).toLowerCase()).toMatch(/block/);
  });

  it("the debounced sync also sends nothing and shows an error", () => {
    jest.useFakeTimers();
    try {
      const { sync, postMessage, showError } = setup();
      sync.debouncedUpdate();
      jest.advanceTimersByTime(1000);
      expect(sentDocument(postMessage)).toHaveLength(0);
      expect(showError).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it("repeated debounced syncs raise one error and keep asking the host to stay dirty", () => {
    jest.useFakeTimers();
    try {
      const { sync, postMessage, showError } = setup();
      for (let i = 0; i < 5; i++) {
        sync.debouncedUpdate();
        jest.advanceTimersByTime(1000);
      }
      expect(sentDocument(postMessage)).toHaveLength(0);
      expect(showError).toHaveBeenCalledTimes(1);
      // Every failure: a save in between may have cleared the host's dirty
      // flag, and the host ignores the message while it is still dirty.
      expect(blockedMessages(postMessage)).toHaveLength(5);
      expect(blockedMessages(postMessage)[0]).toEqual({
        type: MessageType.SAVE_BLOCKED,
        blockType: "heading",
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it("asks the host to keep the document dirty, and an explicit save reports again", async () => {
    jest.useFakeTimers();
    try {
      const { sync, postMessage, showError } = setup();
      sync.debouncedUpdate();
      jest.advanceTimersByTime(1000);
      jest.useRealTimers();
      await sync.saveDocument();
      expect(blockedMessages(postMessage)).toHaveLength(2);
      expect(showError).toHaveBeenCalledTimes(2);
      expect(sentDocument(postMessage)).toHaveLength(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it("reports a new failure after content was sent again", () => {
    jest.useFakeTimers();
    try {
      const { sync, postMessage, showError } = setup();
      sync.debouncedUpdate();
      jest.advanceTimersByTime(1000);
      sync.trackSentContent("fixed");
      sync.debouncedUpdate();
      jest.advanceTimersByTime(1000);
      expect(showError).toHaveBeenCalledTimes(2);
      expect(blockedMessages(postMessage)).toHaveLength(2);
    } finally {
      jest.useRealTimers();
    }
  });
});
