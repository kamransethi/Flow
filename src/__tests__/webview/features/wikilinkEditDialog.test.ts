/**
 * @jest-environment jsdom
 */
import type { EditorView } from "@tiptap/pm/view";
import type { Node as ProsemirrorNode } from "@tiptap/pm/model";
import { showWikilinkEditDialog } from "../../../webview/features/linkPopover";
import { installDialogPolyfill } from "../../helpers/dialogPolyfill";

jest.mock("../../../webview/core/linkDialog", () => ({
  showLinkDialog: jest.fn(),
}));

installDialogPolyfill();

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

const open = () => {
  const tr = { delete: jest.fn(), replaceWith: jest.fn() };
  const view = {
    state: {
      tr,
      schema: { nodes: { wikilink: { create: jest.fn((a) => a) } } },
    },
    dispatch: jest.fn(),
    focus: jest.fn(),
  } as unknown as EditorView;
  const node = {
    attrs: { identifier: "note", alias: "", embedded: false },
    nodeSize: 1,
  } as unknown as ProsemirrorNode;
  showWikilinkEditDialog(view, 3, node);
  return { view, tr, dialog: document.getElementById("wikilink-edit-dialog")! };
};

afterEach(() => {
  document.body.innerHTML = "";
});

describe("showWikilinkEditDialog", () => {
  it("has one primary, Cancel left of it, and Remove far left as danger", () => {
    const { dialog } = open();
    expect(dialog.querySelectorAll(".ui-button-primary")).toHaveLength(1);
    const end = Array.from(
      dialog.querySelectorAll(".ui-dialog-footer-end button"),
    ).map((b) => b.textContent);
    expect(end).toEqual(["Cancel", "Save"]);
    const remove = dialog.querySelector(".ui-dialog-footer-start button")!;
    expect(remove.className).toContain("ui-button-danger");
  });

  it("requires a target and keeps Save disabled with a hint", () => {
    const { dialog } = open();
    const input = dialog.querySelector(
      "#wikilink-identifier-input",
    ) as HTMLInputElement;
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("blur"));
    expect(
      (dialog.querySelector("#wikilink-ok-btn") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(dialog.querySelector(".ui-field-error")).not.toBeNull();
  });

  it("Remove deletes the node and closes", async () => {
    const { dialog, tr, view } = open();
    (dialog.querySelector("#wikilink-remove-btn") as HTMLButtonElement).click();
    await flush();
    expect(tr.delete).toHaveBeenCalledWith(3, 4);
    expect(view.focus).toHaveBeenCalled();
    expect(document.getElementById("wikilink-edit-dialog")).toBeNull();
  });

  it("Escape cancels without editing", async () => {
    const { dialog, view } = open();
    dialog.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await flush();
    expect(view.dispatch).not.toHaveBeenCalled();
    expect(document.getElementById("wikilink-edit-dialog")).toBeNull();
  });
});
