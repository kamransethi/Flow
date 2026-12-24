/** @jest-environment jsdom */
import * as fs from "fs";
import * as path from "path";
import { emitExtensionEvent } from "../../webview/core/extensionEventBus";
import {
  exitFocusMode,
  FOCUS_MODE_CLASS,
  isFocusMode,
} from "../../webview/features/focusMode";

afterEach(() => exitFocusMode());

describe("focus mode", () => {
  it("toggles the body class and shows a Focus mode pill", () => {
    emitExtensionEvent("toggleFocusMode");
    expect(isFocusMode()).toBe(true);
    expect(document.body.classList.contains(FOCUS_MODE_CLASS)).toBe(true);
    const bar = document.querySelector(".focus-mode-bar");
    expect(bar?.textContent).toContain("Focus mode");
    emitExtensionEvent("toggleFocusMode");
    expect(isFocusMode()).toBe(false);
    expect(document.querySelector(".focus-mode-bar")).toBeNull();
  });

  it("exits with the Exit focus button and with Escape", () => {
    emitExtensionEvent("toggleFocusMode");
    document
      .querySelector<HTMLButtonElement>('[aria-label="Exit focus (Esc)"]')
      ?.click();
    expect(isFocusMode()).toBe(false);

    emitExtensionEvent("toggleFocusMode");
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    expect(isFocusMode()).toBe(false);
  });

  it("hides the editor chrome through CSS", () => {
    const css = fs.readFileSync(
      path.resolve(__dirname, "../../webview/features/focusMode.css"),
      "utf8",
    );
    for (const selector of [
      ".formatting-toolbar",
      ".toc-pane",
      ".editor-meta-bar",
      ".ui-find-bar",
    ]) {
      expect(css).toContain(`body.flow-focus-mode ${selector}`);
    }
  });
});
