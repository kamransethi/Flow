/** @jest-environment jsdom */

import { DialogSystem } from "../../../webview/core/dialogSystem";
import { installDialogPolyfill } from "../../helpers/dialogPolyfill";

installDialogPolyfill();

const tick = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("DialogFormField options", () => {
  it("applies id, className, rows, placeholder, autocomplete and helper text", () => {
    DialogSystem.openForm({
      title: "Edit",
      fields: [
        {
          name: "note",
          label: "Note",
          type: "textarea",
          id: "my-note",
          className: "my-class",
          rows: 6,
          placeholder: "Write here",
          autocomplete: "off",
          hint: "Shown to reviewers",
        },
        { name: "url", label: "URL", autocomplete: "url" },
      ],
    });
    const ta = document.querySelector<HTMLTextAreaElement>("#my-note")!;
    expect(ta.rows).toBe(6);
    expect(ta.placeholder).toBe("Write here");
    expect(ta.classList.contains("my-class")).toBe(true);
    expect(ta.getAttribute("autocomplete")).toBe("off");
    expect(ta.getAttribute("aria-describedby")).toContain("my-note-desc");
    expect(document.querySelector(".ui-field-description")?.textContent).toBe(
      "Shown to reviewers",
    );
    expect(
      document
        .querySelectorAll<HTMLInputElement>(".ui-dialog input")[0]
        .getAttribute("autocomplete"),
    ).toBe("url");
  });
});

describe("handle.revalidate", () => {
  it("re-runs validation after outside state changes", () => {
    let blocked = true;
    const handle = DialogSystem.openForm({
      title: "Edit",
      fields: [{ name: "a", label: "A", value: "x" }],
      validate: () => (blocked ? { a: "Blocked" } : null),
    });
    const primary =
      document.querySelector<HTMLButtonElement>(".ui-button-primary")!;
    expect(primary.disabled).toBe(true);
    blocked = false;
    handle.revalidate();
    expect(primary.disabled).toBe(false);
  });
});

describe('mode: "info"', () => {
  it("has one primary Close and no Cancel", () => {
    DialogSystem.openForm({ title: "About", mode: "info", body: "Hello" });
    const labels = [
      ...document.querySelector(".ui-dialog-footer-end")!.children,
    ].map((b) => b.textContent?.trim());
    expect(labels).toEqual(["Close"]);
    expect(document.querySelectorAll(".ui-button-primary")).toHaveLength(1);
  });

  it("Close, Escape and the header button all close it", async () => {
    const a = DialogSystem.openForm({ title: "A", mode: "info" });
    document.querySelector<HTMLButtonElement>(".ui-button-primary")!.click();
    await tick();
    await expect(a.result).resolves.toEqual({});
    expect(document.querySelector(".ui-dialog")).toBeNull();

    const b = DialogSystem.openForm({ title: "B", mode: "info" });
    document
      .querySelector(".ui-dialog")!
      .dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    await expect(b.result).resolves.toBeNull();

    const c = DialogSystem.openForm({ title: "C", mode: "info" });
    document.querySelector<HTMLButtonElement>(".ui-dialog-close")!.click();
    await expect(c.result).resolves.toBeNull();
  });
});
