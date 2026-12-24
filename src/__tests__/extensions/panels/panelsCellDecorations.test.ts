/** @jest-environment jsdom */
import type { JSONContent } from "@tiptap/core";
import { buildPanelsTestEditor } from "./testEditorHelper";
import { resetIconSetsForTests } from "../../../webview/core/iconSets";
import {
  flushPromises,
  installIconFetchMock,
} from "../../helpers/iconFixtures";

function panelDoc(
  cellAttrs: Record<string, unknown>,
  content: JSONContent[],
): JSONContent {
  return {
    type: "doc",
    content: [
      {
        type: "table",
        attrs: { displayMode: "panels" },
        content: [
          {
            type: "tableRow",
            content: [{ type: "tableCell", attrs: cellAttrs, content }],
          },
        ],
      },
    ],
  };
}

describe("panels cell icon decorations", () => {
  it("renders the cell's panelIcon attribute as the icon glyph", () => {
    const element = document.createElement("div");
    const editor = buildPanelsTestEditor(["panelsCellDecorations"], {
      element,
    });
    editor.commands.setContent(
      panelDoc({ panelIcon: "info" }, [
        { type: "paragraph", content: [{ type: "text", text: "Body A" }] },
      ]),
      undefined,
    );
    expect(element.querySelector(".panel-icon-glyph")?.className).toContain(
      "codicon-info",
    );
    editor.destroy();
  });

  it("marks the text before the first line break as the panel title", () => {
    const element = document.createElement("div");
    const editor = buildPanelsTestEditor(["panelsCellDecorations"], {
      element,
    });
    editor.commands.setContent(
      panelDoc({}, [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Option A" },
            { type: "hardBreak" },
            { type: "text", text: "Ships this sprint" },
          ],
        },
      ]),
      undefined,
    );
    const titles = element.querySelectorAll(".panel-title");
    expect([...titles].map((t) => t.textContent)).toEqual(["Option A"]);
    editor.destroy();
  });

  it("marks no inline title when the cell has no line break", () => {
    const element = document.createElement("div");
    const editor = buildPanelsTestEditor(["panelsCellDecorations"], {
      element,
    });
    editor.commands.setContent(
      panelDoc({}, [
        { type: "paragraph", content: [{ type: "text", text: "Body A" }] },
      ]),
      undefined,
    );
    expect(element.querySelector(".panel-title")).toBeNull();
    editor.destroy();
  });

  it("shows the default glyph when the cell has no icon", () => {
    const element = document.createElement("div");
    const editor = buildPanelsTestEditor(["panelsCellDecorations"], {
      element,
    });
    editor.commands.setContent(
      panelDoc({}, [{ type: "paragraph" }]),
      undefined,
    );
    expect(element.querySelector(".panel-icon-glyph")?.className).toContain(
      "codicon-add",
    );
    editor.destroy();
  });

  it("keeps the icon when the cell content is a list", () => {
    const element = document.createElement("div");
    const editor = buildPanelsTestEditor(
      ["panelsCellDecorations", "bulletList", "listItem"],
      { element },
    );
    editor.commands.setContent(
      panelDoc({ panelIcon: "info" }, [
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "one" }],
                },
              ],
            },
          ],
        },
      ]),
      undefined,
    );
    expect(element.querySelector(".panel-icon-glyph")?.className).toContain(
      "codicon-info",
    );
    editor.destroy();
  });

  it("assigns a per-column base color and per-row lightening step, falling back to the background past the palette", () => {
    const element = document.createElement("div");
    document.body.appendChild(element);
    const editor = buildPanelsTestEditor(["panelsCellDecorations"], {
      element,
    });

    const makeRow = () => ({
      type: "tableRow",
      content: Array.from({ length: 6 }, () => ({
        type: "tableCell",
        content: [{ type: "paragraph" }],
      })),
    });
    editor.commands.setContent(
      {
        type: "doc",
        content: [
          {
            type: "table",
            attrs: { displayMode: "panels" },
            content: [makeRow(), makeRow()],
          },
        ],
      },
      undefined,
    );

    const cells = element.querySelectorAll<HTMLElement>(
      '.tableWrapper[data-display-mode="panels"] td',
    );
    expect(cells).toHaveLength(12); // 2 rows x 6 cols

    const base = (el: HTMLElement) =>
      el.style.getPropertyValue("--panel-col-base").trim();
    const step = (el: HTMLElement) =>
      el.style.getPropertyValue("--panel-row-step").trim();

    // Row 0, col 0 → palette color 1, no lightening.
    expect(base(cells[0])).toBe("var(--panel-col-1)");
    expect(step(cells[0])).toBe("0");
    // Row 0, col 4 → palette color 5 (last palette entry).
    expect(base(cells[4])).toBe("var(--panel-col-5)");
    // Row 0, col 5 → past the palette → plain background, step 0.
    expect(base(cells[5])).toBe("var(--editor-bg)");
    expect(step(cells[5])).toBe("0");
    // Row 1, col 0 → same base color, one lightening step down.
    expect(base(cells[6])).toBe("var(--panel-col-1)");
    expect(step(cells[6])).toBe("1");
    // Row 1, col 5 → still background, never lightened.
    expect(base(cells[11])).toBe("var(--editor-bg)");
    expect(step(cells[11])).toBe("0");

    element.remove();
    editor.destroy();
  });

  it("does not decorate cells in an ordinary (non-panels) table", () => {
    const element = document.createElement("div");
    const editor = buildPanelsTestEditor(["panelsCellDecorations"], {
      element,
    });
    editor.commands.insertTable({ rows: 1, cols: 1, withHeaderRow: false });
    expect(element.querySelector(".panel-icon-glyph")).toBeNull();
    editor.destroy();
  });
  describe("SVG icon sets (spec 121 FR-021)", () => {
    beforeEach(() => {
      resetIconSetsForTests();
      installIconFetchMock();
    });

    it("renders a Phosphor panelIcon as an inline SVG inside the glyph", async () => {
      const element = document.createElement("div");
      const editor = buildPanelsTestEditor(["panelsCellDecorations"], {
        element,
      });
      editor.commands.setContent(
        panelDoc({ panelIcon: "ph:rocket-bold" }, [{ type: "paragraph" }]),
        undefined,
      );
      await flushPromises();
      const glyph = element.querySelector(".panel-icon-glyph");
      expect(glyph?.classList.contains("icon-svg")).toBe(true);
      expect(glyph?.querySelector("svg")).not.toBeNull();
      expect(glyph?.classList.contains("icon-missing")).toBe(false);
      editor.destroy();
    });

    it("renders a well-formed but unknown id as the missing-icon glyph", async () => {
      const element = document.createElement("div");
      const editor = buildPanelsTestEditor(["panelsCellDecorations"], {
        element,
      });
      editor.commands.setContent(
        panelDoc({ panelIcon: "ph:not-real" }, [{ type: "paragraph" }]),
        undefined,
      );
      await flushPromises();
      const glyph = element.querySelector(".panel-icon-glyph");
      expect(glyph?.classList.contains("icon-missing")).toBe(true);
      expect(glyph?.getAttribute("title")).toBe("ph:not-real");
      editor.destroy();
    });
  });
});
