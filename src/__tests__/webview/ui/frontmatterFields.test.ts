/** @jest-environment jsdom */

import { onExtensionEvent } from "../../../webview/core/extensionEventBus";
import type { FrontmatterPropertyChange } from "../../../webview/core/frontmatterService";
import { renderFrontmatterFields } from "../../../webview/features/inspector/frontmatterFields";

function editInput(container: HTMLElement, label: string, value: string): void {
  const input = container.querySelector<HTMLInputElement>(
    `input[aria-label="${label}"]`,
  );
  if (!input) throw new Error(`missing input ${label}`);
  input.value = value;
  input.dispatchEvent(new Event("change"));
}

describe("renderFrontmatterFields value types", () => {
  it("keeps number and boolean types when editing those fields", () => {
    const container = document.createElement("div");
    const changes: FrontmatterPropertyChange[] = [];
    const stop = onExtensionEvent("flowPropertyChange", (change) =>
      changes.push(change),
    );
    try {
      renderFrontmatterFields(
        container,
        "priority: 5\ndraft: false\npublished: true",
      );
      editInput(container, "priority", "6");
      editInput(container, "draft", "true");
      expect(changes).toEqual([
        { key: "priority", value: 6 },
        { key: "draft", value: true },
      ]);
    } finally {
      stop();
    }
  });

  it("keeps original array item types when removing an item", () => {
    const container = document.createElement("div");
    const changes: FrontmatterPropertyChange[] = [];
    const stop = onExtensionEvent("flowPropertyChange", (change) =>
      changes.push(change),
    );
    try {
      renderFrontmatterFields(container, "weights:\n  - 1\n  - 2");
      const remove = container.querySelector<HTMLElement>(".ui-chip-remove");
      remove?.click();
      expect(changes.at(-1)).toEqual({ key: "weights", value: [2] });
    } finally {
      stop();
    }
  });

  it("toggles the status menu closed when its pill is clicked twice", () => {
    // Bug: clicking the Properties status pill again stacked a second dropdown.
    const container = document.createElement("div");
    document.body.append(container);
    try {
      renderFrontmatterFields(container, "status: Done");
      const pill = container.querySelector(
        ".inspector-pill",
      ) as HTMLButtonElement;
      pill.click();
      expect(document.querySelectorAll(".ui-menu")).toHaveLength(1);
      pill.click();
      expect(document.querySelectorAll(".ui-menu")).toHaveLength(0);
    } finally {
      container.remove();
    }
  });
});
