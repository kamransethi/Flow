/**
 * @jest-environment jsdom
 *
 * Unit tests for gitSyncDialog.ts — the single commit-message prompt for
 * the "Save to Git" feature.
 */

import { openGitSyncDialog } from "../../../webview/core/gitSyncDialog";
import { installDialogPolyfill } from "../../helpers/dialogPolyfill";

installDialogPolyfill();

const tick = () => new Promise((r) => setTimeout(r, 0));

const dialog = (): HTMLElement =>
  document.querySelector(".ui-dialog") as HTMLElement;

function button(label: string): HTMLButtonElement {
  return Array.from(
    dialog().querySelectorAll<HTMLButtonElement>("button"),
  ).find((b) => b.textContent?.trim() === label)!;
}

function input(): HTMLInputElement {
  return dialog().querySelector<HTMLInputElement>(".ui-field input")!;
}

function setMessageInput(value: string): void {
  input().value = value;
  input().dispatchEvent(new Event("input", { bubbles: true }));
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("openGitSyncDialog", () => {
  it("renders a dialog with a commit message field", () => {
    openGitSyncDialog(jest.fn());
    expect(dialog()).not.toBeNull();
    expect(dialog().querySelector(".ui-field-label")?.textContent).toContain(
      "Commit message",
    );
    expect(input().value).toBe("docs: Save");
    expect(input().selectionStart).toBe(6);
    expect(input().selectionEnd).toBe(10);
  });

  it("accepts plain-language labels and a default message for Save & share", () => {
    openGitSyncDialog(jest.fn(), {
      title: "Save & share",
      fieldLabel: "What changed?",
      primary: "Save & share",
      defaultMessage: "Update Website Redesign",
    });
    expect(dialog().querySelector(".ui-dialog-title")?.textContent).toContain(
      "Save & share",
    );
    expect(dialog().querySelector(".ui-field-label")?.textContent).toContain(
      "What changed?",
    );
    expect(input().value).toBe("Update Website Redesign");
    expect(input().selectionStart).toBe("Update Website Redesign".length);
  });

  it("calls onConfirm with the entered message when Save is clicked", async () => {
    const onConfirm = jest.fn();
    openGitSyncDialog(onConfirm);

    setMessageInput("  Fix typo in intro ");
    button("Save").click();
    await tick();

    expect(onConfirm).toHaveBeenCalledWith("Fix typo in intro");
    expect(dialog()).toBeNull();
  });

  it("confirms when the form is submitted from the commit message field", async () => {
    const onConfirm = jest.fn();
    openGitSyncDialog(onConfirm);

    setMessageInput("docs: Update guide");
    dialog()
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await tick();

    expect(onConfirm).toHaveBeenCalledWith("docs: Update guide");
  });

  it("does not confirm an empty message and says why Save is unavailable", () => {
    const onConfirm = jest.fn();
    openGitSyncDialog(onConfirm);

    setMessageInput("");

    expect(button("Save").disabled).toBe(true);
    expect(dialog().querySelector(".ui-dialog-hint")?.textContent).toContain(
      "Commit message",
    );
    button("Save").click();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(dialog()).not.toBeNull();
  });

  describe("dialog rules", () => {
    it("has exactly one primary, to the right of Cancel", () => {
      openGitSyncDialog(jest.fn());
      expect(dialog().querySelectorAll(".ui-button-primary")).toHaveLength(1);
      const labels = Array.from(
        dialog().querySelector(".ui-dialog-footer-end")!.children,
      ).map((b) => b.textContent?.trim());
      expect(labels).toEqual(["Cancel", "Save"]);
    });

    it("Cancel closes without confirming", () => {
      const onConfirm = jest.fn();
      openGitSyncDialog(onConfirm);
      button("Cancel").click();
      expect(onConfirm).not.toHaveBeenCalled();
      expect(dialog()).toBeNull();
    });

    it("Escape cancels", () => {
      const onConfirm = jest.fn();
      openGitSyncDialog(onConfirm);
      dialog().dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
      expect(onConfirm).not.toHaveBeenCalled();
      expect(dialog()).toBeNull();
    });

    it("a backdrop click does nothing", () => {
      openGitSyncDialog(jest.fn());
      dialog().dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(dialog()).not.toBeNull();
    });
  });

  describe("Generate (retired, spec 140)", () => {
    it("the dialog has no Generate button; host source control writes messages", () => {
      openGitSyncDialog(jest.fn());
      expect(button("Generate")).toBeUndefined();
    });
  });
});
