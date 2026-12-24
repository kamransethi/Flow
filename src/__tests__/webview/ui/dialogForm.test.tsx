/** @jest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { DialogSystem } from "../../../webview/core/dialogSystem";
import { Dialog } from "../../../webview/components/Dialog";
import { installDialogPolyfill } from "../../helpers/dialogPolyfill";

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

installDialogPolyfill();

const q = <T extends Element = HTMLElement>(sel: string): T =>
  document.querySelector<T>(sel) as T;
const tick = () => new Promise((r) => setTimeout(r, 0));

function type(input: HTMLInputElement, value: string) {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("DialogSystem.form", () => {
  let opener: HTMLButtonElement;

  beforeEach(() => {
    document.body.innerHTML = '<button id="opener">Open</button>';
    opener = q<HTMLButtonElement>("#opener");
    opener.focus();
  });

  it("orders the footer: destructive far left, then Cancel, Secondary, Primary", () => {
    void DialogSystem.form({
      title: "Edit",
      primary: "Save",
      secondary: { label: "Apply", onClick: () => undefined },
      destructive: { label: "Delete", onClick: () => undefined },
    });
    const start = [...q(".ui-dialog-footer-start").children].map(
      (b) => b.textContent,
    );
    const end = [...q(".ui-dialog-footer-end").children].map(
      (b) => b.textContent,
    );
    expect(start).toEqual(["Delete"]);
    expect(end).toEqual(["Cancel", "Apply", "Save"]);
    expect(
      q(".ui-dialog-footer-start button").classList.contains(
        "ui-button-danger",
      ),
    ).toBe(true);
    expect(q(".ui-dialog-footer").firstElementChild).toBe(
      q(".ui-dialog-footer-start"),
    );
  });

  it("has exactly one primary action", () => {
    void DialogSystem.form({
      title: "Edit",
      primary: "Save",
      secondary: { label: "Apply", onClick: () => undefined },
    });
    expect(document.querySelectorAll(".ui-button-primary")).toHaveLength(1);
  });

  it("destructive confirmation: solid red primary, Cancel focused", () => {
    void DialogSystem.form({
      title: "Delete file",
      body: "This cannot be undone.",
      destructive: { confirmLabel: "Delete file" },
    });
    expect(document.querySelectorAll(".ui-button-primary")).toHaveLength(0);
    const solid = document.querySelectorAll(".ui-button-danger-solid");
    expect(solid).toHaveLength(1);
    expect(solid[0].textContent).toBe("Delete file");
    const end = [...q(".ui-dialog-footer-end").children];
    expect(end[end.length - 1]).toBe(solid[0]);
    expect(document.activeElement?.textContent).toBe("Cancel");
  });

  it("header has a codicon close button with an accessible name", () => {
    void DialogSystem.form({ title: "Edit", primary: "Save" });
    const close = q(".ui-dialog-close");
    expect(close.getAttribute("aria-label")).toBe("Close");
    expect(close.querySelector(".codicon-close")).not.toBeNull();
  });

  it("Escape cancels and resolves null, restoring focus to the opener", async () => {
    const p = DialogSystem.form({ title: "Edit", primary: "Save" });
    q("dialog").dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await expect(p).resolves.toBeNull();
    expect(document.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("native cancel event cancels", async () => {
    const p = DialogSystem.form({ title: "Edit", primary: "Save" });
    q("dialog").dispatchEvent(new Event("cancel", { cancelable: true }));
    await expect(p).resolves.toBeNull();
  });

  it("backdrop click does nothing", async () => {
    let settled = false;
    void DialogSystem.form({ title: "Edit", primary: "Save" }).then(() => {
      settled = true;
    });
    const dlg = q("dialog");
    dlg.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    dlg.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    await tick();
    expect(settled).toBe(false);
    expect(document.querySelector("dialog")).not.toBeNull();
  });

  it("disables primary with a visible hint until required fields are valid", async () => {
    const p = DialogSystem.form({
      title: "New note",
      primary: "Create",
      fields: [{ name: "name", label: "Name", required: true }],
    });
    const primary = q<HTMLButtonElement>(".ui-button-primary");
    const hint = q(".ui-dialog-hint");
    expect(primary.disabled).toBe(true);
    expect(hint.hidden).toBe(false);
    expect(hint.textContent).toContain("Name");
    expect(primary.getAttribute("aria-describedby")).toBe(hint.id);

    type(q<HTMLInputElement>("input"), "Ideas");
    expect(primary.disabled).toBe(false);
    expect(hint.hidden).toBe(true);

    primary.click();
    await expect(p).resolves.toEqual({ name: "Ideas" });
  });

  it("shows field errors on blur, under the field", () => {
    void DialogSystem.form({
      title: "New note",
      primary: "Create",
      fields: [{ name: "name", label: "Name", required: true }],
    });
    const input = q<HTMLInputElement>("input");
    expect(document.querySelector(".ui-field [role=alert]")).toBeNull();
    input.dispatchEvent(new Event("blur"));
    expect(q(".ui-field [role=alert]").textContent).toBe("Name is required.");
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });

  it("uses form-level validate messages in the hint and the field error", () => {
    void DialogSystem.form({
      title: "Rename",
      primary: "Rename",
      fields: [{ name: "name", label: "Name", value: "a/b" }],
      validate: (v) => (v.name.includes("/") ? { name: "No slashes." } : null),
    });
    expect(q<HTMLButtonElement>(".ui-button-primary").disabled).toBe(true);
    expect(q(".ui-dialog-hint").textContent).toContain("No slashes.");
  });

  it("async submit: pending state, then closes with values", async () => {
    let resolve!: () => void;
    const p = DialogSystem.form({
      title: "Save",
      primary: "Save",
      fields: [{ name: "n", label: "N", value: "x" }],
      onSubmit: () => new Promise<void>((r) => (resolve = r)),
    });
    q<HTMLFormElement>("form").dispatchEvent(
      new Event("submit", { cancelable: true, bubbles: true }),
    );
    await tick();
    expect(q<HTMLButtonElement>(".ui-button-primary").disabled).toBe(true);
    expect(q(".ui-dialog-status").textContent).toContain("Working");
    // cannot be cancelled while pending
    q("dialog").dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    expect(document.querySelector("dialog")).not.toBeNull();
    resolve();
    await expect(p).resolves.toEqual({ n: "x" });
  });

  it("async submit rejection shows the error and keeps the dialog open", async () => {
    void DialogSystem.form({
      title: "Save",
      primary: "Save",
      onSubmit: () => Promise.reject(new Error("Disk is full")),
    });
    q<HTMLFormElement>("form").dispatchEvent(
      new Event("submit", { cancelable: true, bubbles: true }),
    );
    await tick();
    await tick();
    expect(q(".ui-dialog-error").textContent).toBe("Disk is full");
    expect(document.querySelector("dialog")).not.toBeNull();
    expect(q<HTMLButtonElement>(".ui-button-primary").disabled).toBe(false);
  });

  it("confirm() resolves true on confirm and false on cancel", async () => {
    const yes = DialogSystem.confirm({
      title: "Delete",
      message: "Sure?",
      confirmLabel: "Delete",
      destructive: true,
    });
    q<HTMLButtonElement>(".ui-button-danger-solid").click();
    q<HTMLFormElement>("form").dispatchEvent(
      new Event("submit", { cancelable: true, bubbles: true }),
    );
    await expect(yes).resolves.toBe(true);

    const no = DialogSystem.confirm({
      title: "Go",
      message: "Sure?",
      confirmLabel: "Go",
    });
    q<HTMLButtonElement>(".ui-dialog-footer-end button").click();
    await expect(no).resolves.toBe(false);
  });
});

describe("Dialog (React)", () => {
  let container: HTMLElement;
  let root: Root;
  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => act(() => root.unmount()));

  it("renders footer order, one solid-danger primary, and focuses Cancel", () => {
    const onCancel = jest.fn();
    act(() => {
      root.render(
        <Dialog
          open
          title="Reset settings"
          onCancel={onCancel}
          destructive={{ confirmLabel: "Reset", onClick: () => undefined }}
        >
          <p>Body</p>
        </Dialog>,
      );
    });
    expect(document.querySelectorAll(".ui-button-primary")).toHaveLength(0);
    const btns = [...document.querySelectorAll(".ui-dialog-footer button")];
    expect(btns.map((b) => b.textContent)).toEqual(["Cancel", "Reset"]);
    expect(btns[1].classList.contains("ui-button-danger-solid")).toBe(true);
    expect(document.activeElement).toBe(btns[0]);
    // Same size as DialogSystem footers (`createButton` defaults to md).
    for (const b of btns)
      expect(b.classList.contains("ui-button-md")).toBe(true);
  });

  it("disabled primary explains why; Escape cancels; backdrop click does not", () => {
    const onCancel = jest.fn();
    act(() => {
      root.render(
        <Dialog
          open
          title="Name"
          onCancel={onCancel}
          primary={{
            label: "Save",
            onClick: () => undefined,
            disabled: true,
            disabledReason: "Enter a name to save.",
          }}
        />,
      );
    });
    expect(q<HTMLButtonElement>(".ui-button-primary").disabled).toBe(true);
    expect(q(".ui-dialog-hint").textContent).toBe("Enter a name to save.");
    act(() => {
      q("dialog").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onCancel).not.toHaveBeenCalled();
    act(() => {
      q("dialog").dispatchEvent(new Event("cancel", { cancelable: true }));
    });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
