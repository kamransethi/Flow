/** @jest-environment jsdom */

/**
 * Spec 142, AC 12, 13, 20: the webview side of the agent review messages.
 * installAgentReview asks for the host agent, posts the snapshot on an
 * applied external change and Open diff, and answers REVERT_AGENT_CHANGE.
 */

import type { Editor } from "@tiptap/core";
import { MessageType } from "../../../shared/messageTypes";
import { buildPanelsTestEditor } from "../../extensions/panels/testEditorHelper";
import { setMarkdownContentWithoutHistory } from "../../../webview/core/editorExtensions";
import { getEditorMarkdownForSync } from "../../../webview/utils/markdownSerialization";
import { installAgentReview } from "../../../webview/core/agentReviewController";
import {
  _resetHostMessageRouterForTest,
  dispatchHostMessage,
} from "../../../webview/core/hostMessageRouter";

let postMessage: jest.Mock;
let editor: Editor;

beforeEach(() => {
  _resetHostMessageRouterForTest();
  postMessage = jest.fn();
  Object.defineProperty(window, "vscode", {
    value: { postMessage },
    writable: true,
    configurable: true,
  });
  document.body.innerHTML = '<div id="editor"></div>';
  editor = buildPanelsTestEditor(["agentReview", "undoGrouping"], {
    element: document.getElementById("editor") as HTMLElement,
  });
});

afterEach(() => editor.destroy());

const ctx = {
  getEditor: () => editor,
  vscode: { postMessage: jest.fn() },
  getCurrentFrontmatter: () => null,
};

function install(save = jest.fn()) {
  return installAgentReview({
    getEditor: () => editor,
    anchor: () => document.getElementById("editor"),
    save,
  });
}

const sent = (type: string) =>
  postMessage.mock.calls.map((c) => c[0]).filter((m) => m.type === type);

describe("agent review messages (webview)", () => {
  it("asks the host which agent it offers and labels the bar with the answer", () => {
    const review = install();
    expect(sent(MessageType.GET_REVIEW_SOURCE)).toHaveLength(1);
    dispatchHostMessage(
      { type: MessageType.REVIEW_SOURCE, agentName: "VS Code Chat" },
      ctx,
    );
    expect(review.getAgentName()).toBe("VS Code Chat");
    setMarkdownContentWithoutHistory(editor, "A2.\n");
    review.onExternalApplied("A2.\n", "A.\n");
    const bar = document.querySelector('[data-testid="agent-review-bar"]');
    expect(bar?.textContent).toContain("VS Code Chat");
    expect(bar?.textContent).toContain("Agent changed 1 block");
  });

  it("posts EXTERNAL_CHANGE_SNAPSHOT on an applied change and OPEN_AGENT_DIFF from the bar", () => {
    const review = install();
    setMarkdownContentWithoutHistory(editor, "A2.\n");
    review.onExternalApplied("A2.\n", "A.\n");
    expect(sent(MessageType.EXTERNAL_CHANGE_SNAPSHOT)).toEqual([
      {
        type: MessageType.EXTERNAL_CHANGE_SNAPSHOT,
        snapshot: "A.\n",
        agentContent: "A2.\n",
      },
    ]);
    document
      .querySelector<HTMLButtonElement>(
        '[data-testid="agent-review-open-diff"]',
      )
      ?.click();
    expect(sent(MessageType.OPEN_AGENT_DIFF)).toHaveLength(1);
  });

  it("REVERT_AGENT_CHANGE from the host reverts and saves", () => {
    const save = jest.fn();
    install(save);
    setMarkdownContentWithoutHistory(editor, "A.\n\nB2.\n");
    dispatchHostMessage(
      {
        type: MessageType.REVERT_AGENT_CHANGE,
        snapshot: "A.\n\nB.\n",
        agentContent: "A.\n\nB2.\n",
      },
      ctx,
    );
    expect(getEditorMarkdownForSync(editor).trim()).toBe("A.\n\nB.");
    expect(save).toHaveBeenCalledTimes(1);
    expect(sent(MessageType.SHOW_STATUS).map((m) => m.message)).toContain(
      "Agent change reverted",
    );
  });
});
