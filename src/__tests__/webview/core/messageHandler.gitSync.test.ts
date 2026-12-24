/**
 * @jest-environment jsdom
 *
 * Tests for the OPEN_GIT_SYNC_DIALOG wiring in messageHandler.ts —
 * confirms the dialog opens and posts TRIGGER_GIT_SYNC with the entered
 * commit message.
 */

import { triggerGitSyncFlow } from "../../../webview/features/gitSync/gitSyncFlow";
import { MessageType } from "../../../shared/messageTypes";
import { installDialogPolyfill } from "../../helpers/dialogPolyfill";
import { setAiState } from "../../../webview/core/aiState";

installDialogPolyfill();

afterEach(() => {
  document.body.innerHTML = "";
  setAiState({ text: false, vision: false });
});

const generateButton = () =>
  Array.from(
    document.querySelectorAll<HTMLButtonElement>(".ui-dialog button"),
  ).find((b) => b.textContent?.trim() === "Generate");

describe("triggerGitSyncFlow", () => {
  it("opens the dialog and posts TRIGGER_GIT_SYNC with the commit message", () => {
    const postMessage = jest.fn();
    triggerGitSyncFlow({ vscode: { postMessage } as never });

    const dialog = document.querySelector(".ui-dialog") as HTMLElement;
    const input = dialog.querySelector<HTMLInputElement>(
      ".ui-field input, .ui-field textarea",
    )!;
    input.value = "Update README";
    const saveBtn = Array.from(
      dialog.querySelectorAll<HTMLButtonElement>(".ui-dialog-footer button"),
    ).find((b) => b.textContent === "Save")!;
    saveBtn.click();

    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.TRIGGER_GIT_SYNC,
      commitMessage: "Update README",
    });
  });

  it("offers no Generate button while text AI is off", () => {
    setAiState({ text: false, vision: false });
    triggerGitSyncFlow({ vscode: { postMessage: jest.fn() } as never });
    expect(document.querySelector(".ui-dialog")).not.toBeNull();
    expect(generateButton()).toBeUndefined();
  });

  it("never offers Generate, even while text AI is on (spec 140 AC11: host SCM does it)", () => {
    setAiState({ text: true, vision: false });
    const postMessage = jest.fn();
    triggerGitSyncFlow({ vscode: { postMessage } as never });
    expect(document.querySelector(".ui-dialog")).not.toBeNull();
    expect(generateButton()).toBeUndefined();
    expect(postMessage).not.toHaveBeenCalled();
  });
});
