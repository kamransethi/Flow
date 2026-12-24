/** @jest-environment jsdom */
import { buildWebviewSettingsPayload } from "../../editor/webviewSettingsSync";
import { applyWebviewSettings } from "../../webview/webviewSettings";
import { createEditorState } from "../../webview/core/editorState";

describe("reviewCommentAuthor reaches the webview payload and state", () => {
  it("SETTINGS_UPDATE payload carries reviewCommentAuthor", () => {
    expect(typeof buildWebviewSettingsPayload().reviewCommentAuthor).toBe(
      "string",
    );
  });

  it("applyWebviewSettings mirrors reviewCommentAuthor into state.settings", () => {
    const state = createEditorState();
    applyWebviewSettings({ reviewCommentAuthor: "Dana" } as never, state, {
      scheduleTocPaneSelectionRefresh: jest.fn(),
    });
    expect(state.settings.reviewCommentAuthor).toBe("Dana");
  });
});
