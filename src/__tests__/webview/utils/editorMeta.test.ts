/** @jest-environment jsdom */
/**
 * Editor page meta row: chip label from category + first tag, short date,
 * dot-separated stats, and DOM placement inside the paper card.
 */
import { formatLastUpdated } from "../../../webview/core/editorUtils";
import {
  buildMetaStatsParts,
  ensureEditorPaper,
  firstTagValue,
  metaChipLabel,
  renderEditorMetaBar,
} from "../../../webview/utils/editorMeta";

describe("editorMeta helpers", () => {
  it("picks the first tag from arrays and strings", () => {
    expect(firstTagValue({ tags: ["Q4 release", "notes"] })).toBe("Q4 release");
    expect(firstTagValue({ tag: "Q4 release, notes" })).toBe("Q4 release");
    expect(firstTagValue({ tags: [] })).toBe("");
    expect(firstTagValue({})).toBe("");
  });

  it("builds category · first tag chip label with fallbacks", () => {
    expect(metaChipLabel({ category: "Product", tags: ["Q4 release"] })).toBe(
      "Product · Q4 release",
    );
    expect(metaChipLabel({ category: "Product" })).toBe("Product");
    expect(metaChipLabel({ tags: ["Q4 release"] })).toBe("Q4 release");
    expect(metaChipLabel({})).toBe("");
  });

  it("formats the updated date as short day month year", () => {
    const stamp = Date.UTC(2026, 11, 18, 12);
    expect(formatLastUpdated(stamp)).toBe("18 Dec 2026");
    expect(formatLastUpdated(0)).toBe("");
  });

  it("builds plain dot-separated stats parts", () => {
    expect(buildMetaStatsParts("18 Dec 2026", 279, "2 min read")).toEqual([
      "Updated 18 Dec 2026",
      "279 words",
      "2 min read",
    ]);
    expect(buildMetaStatsParts("", 12, "1 min read")).toEqual([
      "12 words",
      "1 min read",
    ]);
  });
});

describe("editorMeta DOM", () => {
  beforeEach(() => {
    document.body.innerHTML =
      '<div class="editor-surface"><div id="editor" class="markdown-editor"></div></div>';
  });

  it("wraps meta bar and editor inside one paper card", () => {
    const editor = document.getElementById("editor") as HTMLElement;
    const metaBar = document.createElement("div");
    metaBar.className = "editor-meta-bar";
    const surface = document.querySelector(".editor-surface") as HTMLElement;
    surface.insertBefore(metaBar, editor);

    const paper = ensureEditorPaper(editor, metaBar);
    expect(paper.className).toBe("editor-paper");
    expect(paper.children).toHaveLength(2);
    expect(paper.children[0]).toBe(metaBar);
    expect(paper.children[1]).toBe(editor);
    expect(ensureEditorPaper(editor, metaBar)).toBe(paper);
  });

  it("renders a category chip with icon button and dot-separated stats", () => {
    const metaBar = document.createElement("div");
    metaBar.className = "editor-meta-bar";
    const onCategoryClick = jest.fn();
    renderEditorMetaBar(metaBar, {
      frontmatter: {
        category: "Product",
        tags: ["Q4 release"],
        icon: "rocket",
      },
      words: 279,
      readingTime: "2 min read",
      updatedLabel: "18 Dec 2026",
      onCategoryClick,
    });

    const chip = metaBar.querySelector(".meta-chip") as HTMLElement;
    expect(chip).not.toBeNull();
    expect(chip.querySelector(".meta-fm-icon-btn")).not.toBeNull();
    const cat = chip.querySelector(".meta-fm-cat-btn") as HTMLButtonElement;
    expect(cat.textContent).toBe("Product · Q4 release");
    cat.click();
    expect(onCategoryClick).toHaveBeenCalledWith(cat, "Product");
    expect(
      Array.from(metaBar.querySelectorAll(".meta-part")).map(
        (n) => n.textContent,
      ),
    ).toEqual(["Updated 18 Dec 2026", "279 words", "2 min read"]);
    expect(metaBar.querySelectorAll(".meta-sep")).toHaveLength(2);
  });

  it("uses the folder icon when there is no frontmatter icon", () => {
    const metaBar = document.createElement("div");
    renderEditorMetaBar(metaBar, {
      frontmatter: { category: "Product" },
      words: 10,
      readingTime: "1 min read",
      updatedLabel: "",
      onCategoryClick: jest.fn(),
    });
    const chip = metaBar.querySelector(".meta-chip") as HTMLElement;
    expect(chip.querySelector(".meta-chip-lead svg")).not.toBeNull();
    expect(chip.querySelector(".meta-fm-icon-btn")).toBeNull();
  });

  it("renders the frontmatter status pill that writes the status key", () => {
    const metaBar = document.createElement("div");
    renderEditorMetaBar(metaBar, {
      frontmatter: {
        category: "Product",
        tags: ["Q4 release"],
        status: "In review",
      },
      words: 10,
      readingTime: "1 min read",
      updatedLabel: "",
      onCategoryClick: jest.fn(),
    });
    const pill = metaBar.querySelector(
      ".meta-status-pill",
    ) as HTMLButtonElement;
    expect(pill).not.toBeNull();
    expect(pill.textContent).toContain("In review");
    expect(pill.getAttribute("aria-haspopup")).toBe("menu");
    expect(pill.getAttribute("aria-expanded")).toBe("false");

    // Selecting a status from the menu writes the frontmatter key via the event.
    const { onExtensionEvent } = jest.requireActual(
      "../../../webview/core/extensionEventBus",
    );
    const seen: unknown[] = [];
    const off = onExtensionEvent("flowPropertyChange", (change: unknown) => {
      seen.push(change);
    });
    pill.click();
    const menu = document.querySelector(".ui-menu");
    expect(menu?.textContent).toContain("Done");
    (
      Array.from(
        menu?.querySelectorAll<HTMLElement>(".ui-menu-item") ?? [],
      ).find((item) => item.textContent?.includes("Done")) as HTMLElement
    )?.click();
    off();
    expect(seen).toContainEqual({ key: "status", value: "Done" });
    menu?.remove();
  });

  it("toggles the status menu closed when the meta pill is clicked twice", () => {
    // Bug: clicking the status pill again stacked a second dropdown.
    const metaBar = document.createElement("div");
    renderEditorMetaBar(metaBar, {
      frontmatter: { status: "Done" },
      words: 10,
      readingTime: "1 min read",
      updatedLabel: "",
      onCategoryClick: jest.fn(),
    });
    const pill = metaBar.querySelector(
      ".meta-status-pill",
    ) as HTMLButtonElement;
    pill.click();
    expect(document.querySelectorAll(".ui-menu")).toHaveLength(1);
    pill.click();
    expect(document.querySelectorAll(".ui-menu")).toHaveLength(0);
  });
});
