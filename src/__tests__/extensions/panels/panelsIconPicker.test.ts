/** @jest-environment jsdom */
import type { JSONContent } from "@tiptap/core";
import { buildPanelsTestEditor } from "./testEditorHelper";

jest.mock("../../../webview/utils/iconPicker", () => {
  const actual = jest.requireActual("../../../webview/utils/iconPicker");
  return {
    ...actual,
    showIconPicker: jest.fn(),
  };
});

import { ICON_SET_IDS } from "../../../shared/iconRef";
import {
  showIconPicker,
  type IconPickerOptions,
} from "../../../webview/utils/iconPicker";

const showIconPickerMock = showIconPicker as jest.MockedFunction<
  typeof showIconPicker
>;

/** Options passed to the most recent `showIconPicker` call. */
function lastPickerOptions(): IconPickerOptions {
  const call = showIconPickerMock.mock.calls.at(-1);
  if (!call) throw new Error("showIconPicker was not called");
  return call[1];
}

function singlePanelDoc(panelIcon: string | null): JSONContent {
  return {
    type: "doc",
    content: [
      {
        type: "table",
        attrs: { displayMode: "panels" },
        content: [
          {
            type: "tableRow",
            content: [
              {
                type: "tableCell",
                attrs: { panelIcon },
                content: [
                  {
                    type: "paragraph",
                    content: [{ type: "text", text: "Title A" }],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}

function firstCell(json: JSONContent): JSONContent | undefined {
  return json.content?.[0]?.content?.[0]?.content?.[0];
}

beforeEach(() => {
  showIconPickerMock.mockClear();
});

describe("panels cell icon picker button", () => {
  it("opens the picker and stores the chosen icon on the cell", () => {
    const element = document.createElement("div");
    const editor = buildPanelsTestEditor(["panelsCellDecorations"], {
      element,
    });
    editor.commands.insertTable({ rows: 1, cols: 1, withHeaderRow: false });
    editor.commands.updateAttributes("table", { displayMode: "panels" });

    const pickerBtn = element.querySelector(".panel-icon-col") as HTMLElement;
    expect(pickerBtn).not.toBeNull();
    pickerBtn.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(showIconPickerMock).toHaveBeenCalledTimes(1);
    lastPickerOptions().onSelect("star");

    const json: JSONContent = editor.getJSON();
    const cell = json.content?.[0]?.content?.[0]?.content?.[0];
    expect(cell?.attrs?.panelIcon).toBe("star");
    editor.destroy();
  });

  it("replaces an existing icon", () => {
    const element = document.createElement("div");
    const editor = buildPanelsTestEditor(["panelsCellDecorations"], {
      element,
    });
    editor.commands.setContent({
      type: "doc",
      content: [
        {
          type: "table",
          attrs: { displayMode: "panels" },
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  attrs: { panelIcon: "info" },
                  content: [
                    {
                      type: "paragraph",
                      content: [{ type: "text", text: "Title A" }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    // Confirm the ORIGINAL glyph is rendered before any swap.
    expect(element.querySelector(".panel-icon-glyph")?.className).toContain(
      "codicon-info",
    );

    const pickerBtn = element.querySelector(".panel-icon-col") as HTMLElement;
    expect(pickerBtn).not.toBeNull();
    pickerBtn.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    lastPickerOptions().onSelect("star");

    const json: JSONContent = editor.getJSON();
    const cell = json.content?.[0]?.content?.[0]?.content?.[0];
    expect(cell?.attrs?.panelIcon).toBe("star");
    expect(cell?.content?.[0]?.content?.[0]?.text).toBe("Title A");

    // I4 fix-round-2 regression test: `:info:` -> `:star:` is a SAME-LENGTH
    // swap (both 6-char shortcodes). The widget's remount identity is its
    // `key`, not its position — a position-only key (`panel-icon-glyph-${pos}`)
    // left this key unchanged across the swap, so ProseMirror never
    // re-invoked `render()` and the OLD glyph stayed on screen even though
    // the underlying markdown text (asserted above) had correctly changed.
    // Checking only the JSON/markdown text (as the assertion above does)
    // cannot catch this — it must check the actual RENDERED glyph element.
    const glyph = element.querySelector(".panel-icon-glyph");
    expect(glyph?.className).toContain("codicon-star");
    expect(glyph?.className).not.toContain("codicon-info");
    editor.destroy();
  });

  // I4 fix regression test — this specifically exercises the four problems
  // the final whole-branch review found (no decoration caching, no stable
  // widget key, no mousedown preventDefault, stale-position closure). A
  // synthetic `click` alone (the two tests above) doesn't exercise any of
  // them, because nothing rebuilds decorations between the click target
  // lookup and the click. This test dispatches a REAL mousedown-then-click
  // sequence (matching a real browser) and forces a genuine decoration
  // rebuild in between — a doc-changing transaction elsewhere, the same
  // kind a real browser's mousedown-triggered ProseMirror selection sync
  // would cause via panelsCellDecorations' "document" update strategy — and
  // confirms the SAME button DOM node survives (reused via its stable key)
  // so the click still reaches the handler.
  //
  // Verified this discriminates: reverting panelsCellDecorations.ts to the
  // pre-fix version (`props.decorations: (state) => buildDecorations(...)`,
  // no plugin-state caching, no widget `key`) makes this test fail — the
  // rebuild destroys and recreates the button (a new DOM node, loses the
  // original listeners), so `rebuiltBtn` is a different element than
  // `pickerBtn` and the click that follows never reaches
  // `showIconPicker`.
  it("picker button survives a decoration rebuild between mousedown and click", () => {
    const element = document.createElement("div");
    document.body.appendChild(element);
    const editor = buildPanelsTestEditor(
      ["panelsCellDecorations", "panelsCommands"],
      { element },
    );
    editor.commands.insertPanelsTable(1, 2);

    const pickerBtn = element.querySelector(".panel-icon-col") as HTMLElement;
    expect(pickerBtn).not.toBeNull();

    pickerBtn.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));

    // Force a genuine decoration rebuild between mousedown and click: a
    // real doc-changing transaction elsewhere in the document.
    editor.commands.insertContentAt(editor.state.doc.content.size, {
      type: "paragraph",
    });

    const rebuiltBtn = element.querySelector(".panel-icon-col") as HTMLElement;
    expect(rebuiltBtn).toBe(pickerBtn);

    rebuiltBtn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(showIconPickerMock).toHaveBeenCalledTimes(1);

    element.remove();
    editor.destroy();
  });
  describe("icon sets (spec 121 FR-021)", () => {
    function mount(panelIcon: string | null) {
      const element = document.createElement("div");
      const editor = buildPanelsTestEditor(["panelsCellDecorations"], {
        element,
      });
      editor.commands.setContent(singlePanelDoc(panelIcon));
      const open = () =>
        (element.querySelector(".panel-icon-col") as HTMLElement).dispatchEvent(
          new MouseEvent("click", { bubbles: true }),
        );
      return { element, editor, open };
    }

    it("opens the picker with every icon set, the current icon and Remove", () => {
      const { editor, open } = mount("ph:rocket-bold");
      open();
      const options = lastPickerOptions();
      expect(options.sets).toEqual(ICON_SET_IDS);
      expect(options.current).toBe("ph:rocket-bold");
      expect(options.allowRemove).toBe(true);
      // Panels remember their own last tab + weight (spec 121 FR-011).
      expect(options.context).toBe("panels");
      expect(typeof options.onRemove).toBe("function");
      editor.destroy();
    });

    it("hides Remove when the cell has no icon yet", () => {
      const { editor, open } = mount(null);
      open();
      const options = lastPickerOptions();
      expect(options.current).toBeNull();
      expect(options.allowRemove).toBe(false);
      editor.destroy();
    });

    it("stores a picked Phosphor id on the cell and serializes it as `:icon[ph:…]:`", () => {
      const { editor, open } = mount(null);
      open();
      lastPickerOptions().onSelect("ph:rocket-bold");
      expect(firstCell(editor.getJSON())?.attrs?.panelIcon).toBe(
        "ph:rocket-bold",
      );
      expect(editor.getMarkdown()).toContain(
        ":icon[ph:rocket-bold]:<br>Title A",
      );
      editor.destroy();
    });

    it("Remove icon clears panelIcon and drops the shortcode line", () => {
      const { editor, open } = mount("fa6-solid:house");
      open();
      lastPickerOptions().onRemove?.();
      const cell = firstCell(editor.getJSON());
      expect(cell?.attrs?.panelIcon).toBeNull();
      expect(cell?.content?.[0]?.content?.[0]?.text).toBe("Title A");
      expect(editor.getMarkdown()).not.toContain(":icon[");
      editor.destroy();
    });

    it("remounts the glyph when the icon changes set (widget key carries the id)", () => {
      const { element, editor, open } = mount("check");
      const before = element.querySelector(".panel-icon-col");
      expect(element.querySelector(".panel-icon-glyph")?.className).toContain(
        "codicon-check",
      );
      open();
      lastPickerOptions().onSelect("ph:rocket-bold");
      const after = element.querySelector(".panel-icon-col");
      expect(after).not.toBe(before);
      const glyph = element.querySelector(".panel-icon-glyph");
      // SVG sets render a same-size placeholder, filled once the set loads.
      expect(glyph?.classList.contains("icon-svg")).toBe(true);
      expect(glyph?.className).not.toContain("codicon-check");

      // Removing returns to the default "+" affordance.
      open();
      lastPickerOptions().onRemove?.();
      expect(element.querySelector(".panel-icon-glyph")?.className).toContain(
        "codicon-add",
      );
      editor.destroy();
    });
  });
});
