/** @jest-environment jsdom */
jest.mock("../../../webview/utils/markdownSerialization", () => ({
  getEditorMarkdownForSync: () => "hello RAPID",
}));
jest.mock("../../../webview/core/pendingExternalWrites");
jest.mock("../../../webview/utils/imageUploadState", () => ({
  hasPendingImageSaves: jest.fn(() => false),
  getPendingImageCount: jest.fn(() => 0),
  addPendingImageSave: jest.fn(),
  removePendingImageSave: jest.fn(),
}));

import { createEditorSync } from "../../../webview/core/editorSync";
import * as imageUploadState from "../../../webview/utils/imageUploadState";
import { MessageType } from "../../../shared/messageTypes";

function setup() {
  const postMessage = jest.fn();
  const state = {
    editor: {
      getText: () => "hello RAPID",
      state: { doc: { content: { size: 11 } } },
    },
    updateTimeout: null,
    compressTables: false,
    trimBlankLines: false,
    frontmatterService: { getRawYaml: () => null, getBodySeparator: () => "" },
  };
  const sync = createEditorSync(state as never, {
    vscode: { postMessage },
    reportIssue: jest.fn(),
    showError: jest.fn(),
    log: jest.fn(),
  });
  return { sync, postMessage, state };
}

const edits = (postMessage: jest.Mock) =>
  postMessage.mock.calls.filter(([m]) => m.type === MessageType.EDIT);

describe("editorSync flushPendingEdit (spec 235 retain-off)", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    (imageUploadState.hasPendingImageSaves as jest.Mock).mockReturnValue(false);
  });
  afterEach(() => jest.useRealTimers());

  it("sends the pending EDIT immediately on hide before the 300 ms debounce", () => {
    const { sync, postMessage } = setup();
    sync.debouncedUpdate();
    expect(edits(postMessage)).toHaveLength(0);
    sync.flushPendingEdit();
    expect(edits(postMessage)).toHaveLength(1);
    expect(edits(postMessage)[0][0].content).toBe("hello RAPID");
    jest.advanceTimersByTime(500);
    expect(edits(postMessage)).toHaveLength(1);
  });

  it("still sends the current document on hide while an image save is pending", () => {
    (imageUploadState.hasPendingImageSaves as jest.Mock).mockReturnValue(true);
    const { sync, postMessage } = setup();
    sync.debouncedUpdate();
    jest.advanceTimersByTime(300);
    // Normal debounce defers while the image save is in flight.
    expect(edits(postMessage)).toHaveLength(0);
    expect(sync.flushPendingEdit).toBeDefined();
    sync.flushPendingEdit();
    expect(edits(postMessage)).toHaveLength(1);
  });
});
