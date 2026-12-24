/** @jest-environment jsdom */

import { installDialogPolyfill } from "../../helpers/dialogPolyfill";
import { confirmDestructive } from "../../../webview/chrome/settings/confirmDestructive";

installDialogPolyfill();

const opts = {
  title: "Remove token?",
  message: "This deletes the stored token.",
  confirmLabel: "Remove",
};

function button(label: string): HTMLButtonElement {
  const found = Array.from(document.querySelectorAll("button")).find(
    (b) => b.textContent === label,
  );
  if (!found) throw new Error(`No button "${label}"`);
  return found;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("confirmDestructive", () => {
  it("renders the confirm action as the solid red danger button", async () => {
    const result = confirmDestructive(opts);
    expect(button("Remove").className).toContain("ui-button-danger-solid");
    expect(document.body.textContent).toContain(
      "This deletes the stored token.",
    );
    button("Cancel").click();
    await result;
  });

  it("resolves true on confirm", async () => {
    const result = confirmDestructive(opts);
    button("Remove").click();
    await expect(result).resolves.toBe(true);
    expect(document.querySelector(".ui-dialog[open]")).toBeNull();
  });

  it("resolves false on cancel", async () => {
    const result = confirmDestructive(opts);
    button("Cancel").click();
    await expect(result).resolves.toBe(false);
  });

  it("resolves false on Escape", async () => {
    const result = confirmDestructive(opts);
    document
      .querySelector("dialog")
      ?.dispatchEvent(new Event("cancel", { cancelable: true }));
    await expect(result).resolves.toBe(false);
  });
});
