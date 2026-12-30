/**
 * Spec 144 (content polish): vertical rhythm inside containers and
 * viewport-scaled side padding, measured as computed style in the real editor
 * (visual-editor.html mounts the production extensions and webview.css).
 */
import { test, expect, type Page } from "@playwright/test";
import { settle } from "./playwrightWait";

type EditorWindow = Window & {
  editorAPI?: { isReady?: () => boolean; setMarkdown: (m: string) => void };
};

const MARKDOWN = `First top-level paragraph.

Second top-level paragraph.

> Quote one.
>
> Quote two.
>
> Quote three.

> [!NOTE]
> Alert one.
>
> Alert two.

- Item with two paragraphs.

  Second paragraph of the item.

- Tight item
`;

async function seed(page: Page): Promise<void> {
  await page.goto("/visual-editor.html");
  await page.waitForFunction(() =>
    Boolean((window as EditorWindow).editorAPI?.isReady?.()),
  );
  // Let the editor follow the viewport, as it does in a real pane.
  await page.addStyleTag({
    content:
      "html, body { padding: 0 !important; } #editor { width: auto !important; }",
  });
  await page.evaluate((md) => {
    (window as EditorWindow).editorAPI?.setMarkdown(md);
  }, MARKDOWN);
  await settle(page);
}

/** Computed margin-top in px of the nth child (0-based) of a container. */
function marginTop(page: Page, containerSel: string, childIndex: number) {
  return page.evaluate(
    ([sel, idx]) => {
      const container = document.querySelector(sel as string);
      const child = container?.children[idx as number];
      if (!child) throw new Error(`no child ${idx} in ${sel}`);
      return parseFloat(getComputedStyle(child).marginTop);
    },
    [containerSel, childIndex] as const,
  );
}

function flowSpace3(page: Page): Promise<number> {
  return page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.marginTop = "var(--flow-space-3)";
    document.body.appendChild(probe);
    const px = parseFloat(getComputedStyle(probe).marginTop);
    probe.remove();
    return px;
  });
}

test.describe("content rhythm inside containers (spec 144, AC 1)", () => {
  test.beforeEach(async ({ page }) => {
    await seed(page);
  });

  test("a following block in a blockquote takes --flow-space-3, the first takes none", async ({
    page,
  }) => {
    const gap = await flowSpace3(page);
    expect(gap).toBeGreaterThan(0);
    const sel = "#editor blockquote:not(.github-alert)";
    expect(await marginTop(page, sel, 0)).toBe(0);
    expect(await marginTop(page, sel, 1)).toBe(gap);
    expect(await marginTop(page, sel, 2)).toBe(gap);
  });

  test("a following block in a GitHub alert body takes --flow-space-3, the first takes none", async ({
    page,
  }) => {
    const gap = await flowSpace3(page);
    // The alert renders its paragraphs inside .github-alert-content.
    const sel = "#editor .github-alert .github-alert-content";
    expect(await marginTop(page, sel, 0)).toBe(0);
    expect(await marginTop(page, sel, 1)).toBe(gap);
  });

  test("a second paragraph inside a list item takes --flow-space-3", async ({
    page,
  }) => {
    const gap = await flowSpace3(page);
    const sel = "#editor li:has(> p + p)";
    expect(await page.locator(sel).count()).toBeGreaterThan(0);
    expect(await marginTop(page, sel, 1)).toBe(gap);
    expect(await marginTop(page, sel, 0)).toBe(0);
  });

  test("a second block inside a table cell takes --flow-space-3", async ({
    page,
  }) => {
    // The probe must sit inside the editor root (the container rhythm is
    // scoped to .markdown-editor), and ProseMirror re-parses foreign DOM
    // asynchronously, so measure in the same task that inserts it.
    const [first, second] = await page.evaluate(() => {
      const root = document.querySelector("#editor .markdown-editor");
      const table = document.createElement("table");
      table.innerHTML = "<tbody><tr><td><p>one</p><p>two</p></td></tr></tbody>";
      root?.appendChild(table);
      const [a, b] = Array.from(table.querySelectorAll("td > p"));
      const out = [
        parseFloat(getComputedStyle(a).marginTop),
        parseFloat(getComputedStyle(b).marginTop),
      ];
      table.remove();
      return out;
    });
    const gap = await flowSpace3(page);
    expect(first).toBe(0);
    expect(second).toBe(gap);
  });

  test("a panel card's first block stays level with its icon (the icon widget is not a block)", async ({
    page,
  }) => {
    await page.evaluate(() => {
      (window as EditorWindow).editorAPI?.setMarkdown(
        "::: panels\n| :check:<br>Option A<br>Ships | :rocket:<br>Option C<br>Flag |\n| --- | --- |\n:::\n",
      );
    });
    const cell = page.locator(
      '#editor .tableWrapper[data-display-mode="panels"] :is(th, td)',
    );
    await expect(cell.first().locator(".panel-icon-col")).toBeAttached();
    const top = await cell.first().evaluate((el) => {
      const icon = el.querySelector(":scope > .panel-icon-col");
      const block = icon?.nextElementSibling;
      if (!block) throw new Error("no block after the panel icon");
      return parseFloat(getComputedStyle(block).marginTop);
    });
    expect(top).toBe(0);
  });

  test("top-level paragraph spacing is unchanged (--flow-space-3 between paragraphs)", async ({
    page,
  }) => {
    const gap = await flowSpace3(page);
    expect(await marginTop(page, "#editor .markdown-editor", 1)).toBe(gap);
  });
});

test.describe("viewport-scaled side padding (spec 144, AC 7)", () => {
  async function sidePadding(page: Page, width: number): Promise<number> {
    await page.setViewportSize({ width, height: 800 });
    await settle(page);
    return page.evaluate(() =>
      parseFloat(
        getComputedStyle(document.querySelector("#editor .markdown-editor")!)
          .paddingLeft,
      ),
    );
  }

  test("side padding is smaller in a 600 px pane than in a 1600 px pane", async ({
    page,
  }) => {
    await seed(page);
    const narrow = await sidePadding(page, 600);
    const wide = await sidePadding(page, 1600);
    expect(narrow).toBeGreaterThan(0);
    expect(narrow).toBeLessThan(wide);
  });

  test("side padding is no longer the fixed 30px", async ({ page }) => {
    await seed(page);
    const wide = await sidePadding(page, 1600);
    const narrow = await sidePadding(page, 600);
    expect([narrow, wide]).not.toEqual([30, 30]);
    expect(wide).not.toBe(30);
  });
});
