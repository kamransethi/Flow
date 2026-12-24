/** @jest-environment jsdom */

import { DialogSystem } from "../../../webview/core/dialogSystem";
import { getFormParts } from "../../../webview/core/dialogFormParts";
import { installDialogPolyfill } from "../../helpers/dialogPolyfill";

installDialogPolyfill();

afterEach(() => {
  document.body.innerHTML = "";
});

describe("getFormParts", () => {
  it("finds Cancel, the primary and the declared field roots", () => {
    const handle = DialogSystem.openForm({
      title: "Edit",
      primary: "Save",
      fields: [
        { name: "a", label: "A" },
        { name: "b", label: "B" },
      ],
    });
    const parts = getFormParts(handle.dialog);
    expect(parts.cancel.textContent?.trim()).toBe("Cancel");
    expect(parts.primary.textContent?.trim()).toBe("Save");
    expect(parts.fieldRoots).toHaveLength(2);
  });

  it("ignores fields nested inside the free-form body", () => {
    const body = document.createElement("div");
    const inner = document.createElement("div");
    inner.className = "ui-field";
    body.appendChild(inner);
    const handle = DialogSystem.openForm({
      title: "Edit",
      body,
      fields: [{ name: "a", label: "A" }],
    });
    expect(getFormParts(handle.dialog).fieldRoots).toHaveLength(1);
  });

  it("relabels the primary and re-runs validation", () => {
    let blocked = true;
    const handle = DialogSystem.openForm({
      title: "Edit",
      primary: "Save",
      fields: [{ name: "a", label: "A" }],
      validate: () => (blocked ? { a: "Not yet." } : null),
    });
    const parts = getFormParts(handle.dialog);
    expect(parts.primary.disabled).toBe(true);

    parts.setPrimaryLabel("Apply");
    expect(parts.primary.textContent?.trim()).toBe("Apply");

    blocked = false;
    handle.revalidate();
    expect(parts.primary.disabled).toBe(false);
  });

  it("throws for a dialog that is not a form dialog", () => {
    expect(() =>
      getFormParts(document.createElement("dialog") as HTMLDialogElement),
    ).toThrow("Not a DialogSystem form dialog");
  });
});
