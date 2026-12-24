/**
 * @jest-environment jsdom
 *
 * Tests for the "Save to Git" editor command (surfaced in the toolbar's
 * Export menu).
 */

import "../../../webview/features/gitSync/gitSyncToolbar";
import {
  commandIcon,
  commandLabel,
  getEditorCommand,
  runEditorCommand,
} from "../../../webview/core/editorCommands";
import { MessageType } from "../../../shared/messageTypes";
import { installDialogPolyfill } from "../../helpers/dialogPolyfill";

const postMessage = jest.fn();
jest.mock("../../../webview/utils/vscodeApi", () => ({
  getVscodeApi: () => ({ postMessage }),
}));

installDialogPolyfill();

afterEach(() => {
  document.body.innerHTML = "";
  postMessage.mockClear();
});

describe("gitSyncToolbar command", () => {
  it("registers export.git with a git-commit icon, not the GitHub mark", () => {
    expect(getEditorCommand("export.git")).toBeDefined();
    expect(commandLabel("export.git")).toBe("Save to Git");
    expect(commandIcon("export.git")).toBe("git-commit");
  });

  it("opens the commit-message dialog and sends the commit message", () => {
    runEditorCommand("export.git", {} as never);

    const dialog = document.querySelector(".ui-dialog") as HTMLElement;
    expect(dialog).not.toBeNull();

    const input = dialog.querySelector<HTMLInputElement>(".ui-field input")!;
    input.value = "Update notes";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const saveBtn = Array.from(
      dialog.querySelectorAll<HTMLButtonElement>("button"),
    ).find((b) => b.textContent?.trim() === "Save")!;
    saveBtn.click();

    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.TRIGGER_GIT_SYNC,
      commitMessage: "Update notes",
    });
  });
});
