/** @jest-environment jsdom */
/** The custom-instruction dialog opened from the selection menu. */
import type { Editor } from "@tiptap/core";
import { MessageType } from "../../shared/messageTypes";
import {
  dismissAiRefineStatus,
  initAiRefineUI,
  showCustomRefineInput,
} from "../../webview/features/aiRefineUI";
import { installDialogPolyfill } from "../helpers/dialogPolyfill";

installDialogPolyfill();

const tick = () => new Promise((r) => setTimeout(r, 0));
const dlg = (): HTMLElement => document.querySelector(".ui-dialog")!;
const primary = (): HTMLButtonElement =>
  dlg().querySelector<HTMLButtonElement>(".ui-button-primary")!;

const posted: Array<Record<string, unknown>> = [];
const focus = jest.fn();
const editor = { commands: { focus } } as unknown as Editor;

function type(value: string) {
  const ta = dlg().querySelector("textarea")!;
  ta.value = value;
  ta.dispatchEvent(new Event("input", { bubbles: true }));
}

beforeEach(() => {
  posted.length = 0;
  focus.mockClear();
  document.body.innerHTML = "";
  initAiRefineUI({
    postMessage: (m: Record<string, unknown>) => posted.push(m),
  });
  dismissAiRefineStatus();
});

describe("showCustomRefineInput", () => {
  it("has exactly one primary, Refine, to the right of Cancel", () => {
    showCustomRefineInput(editor, "text", 1, 5);
    expect(dlg().querySelectorAll(".ui-button-primary")).toHaveLength(1);
    const labels = Array.from(
      dlg().querySelector(".ui-dialog-footer-end")!.children,
    ).map((b) => b.textContent?.trim());
    expect(labels).toEqual(["Cancel", "Refine"]);
  });

  it("keeps Refine disabled, with a hint, until an instruction is typed", () => {
    showCustomRefineInput(editor, "text", 1, 5);
    expect(primary().disabled).toBe(true);
    expect(dlg().querySelector(".ui-dialog-hint")?.textContent).toContain(
      "Instruction",
    );
  });

  it("sends the instruction and returns focus to the editor", async () => {
    showCustomRefineInput(editor, "text", 1, 5);
    type("  make it formal ");
    primary().click();
    await tick();

    expect(posted[0]).toMatchObject({
      type: MessageType.AI_REFINE,
      mode: "custom:make it formal",
      selectedText: "text",
      from: 1,
      to: 5,
    });
    expect(dlg()).toBeNull();
    expect(focus).toHaveBeenCalled();
  });

  it("Escape cancels without sending", async () => {
    showCustomRefineInput(editor, "text", 1, 5);
    dlg().dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await tick();
    expect(dlg()).toBeNull();
    expect(posted).toHaveLength(0);
    expect(focus).toHaveBeenCalled();
  });

  it("a backdrop click does nothing", () => {
    showCustomRefineInput(editor, "text", 1, 5);
    dlg().dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(dlg()).not.toBeNull();
  });
});
