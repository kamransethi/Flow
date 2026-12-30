/**
 * Moving around blocks in a real browser (spec 126, review T-11, T-12, T-20,
 * § 9.3).
 *
 * Uses syntax-roundtrip.html (the PRODUCTION extension list), because the
 * behaviour under test is the interplay of every keymap, node view and the
 * gap cursor — jsdom has no caret movement, so only Chromium can show a
 * stuck caret.
 */

import { test, expect, Page } from "@playwright/test";

interface SelectionInfo {
  type: string;
  from: number;
  to: number;
  node: string | null;
  parent: string;
  parentText: string;
  topIndex: number;
}

interface SyntaxRoundtripAPI {
  isReady(): boolean;
  setMarkdown(md: string): void;
  getMarkdown(): string;
  getSelection(): SelectionInfo;
  setCaret(pos: number): void;
  findNodes(typeName: string): number[];
  topLevelTypes(): string[];
}

type HarnessWindow = Window & { editorAPI?: SyntaxRoundtripAPI };

const PAGE = "/syntax-roundtrip.html";

async function open(page: Page, md: string): Promise<void> {
  await page.goto(PAGE);
  await page.waitForFunction(
    () => (window as HarnessWindow).editorAPI?.isReady() === true,
    undefined,
    { timeout: 10_000 },
  );
  await page.evaluate(
    (content) => (window as HarnessWindow).editorAPI?.setMarkdown(content),
    md,
  );
}

/**
 * Native caret moves reach ProseMirror through the async `selectionchange`
 * event, so let it land before reading the editor selection.
 */
async function settle(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

async function press(page: Page, key: string): Promise<void> {
  await page.keyboard.press(key);
  await settle(page);
}

async function typeText(page: Page, text: string): Promise<void> {
  await page.keyboard.type(text);
  await settle(page);
}

const selection = (page: Page) =>
  page.evaluate(() => {
    const api = (window as HarnessWindow).editorAPI;
    if (!api) throw new Error("editorAPI missing");
    return api.getSelection();
  });

const topLevelTypes = (page: Page) =>
  page.evaluate(
    () => (window as HarnessWindow).editorAPI?.topLevelTypes() ?? [],
  );

const markdown = (page: Page) =>
  page.evaluate(() => (window as HarnessWindow).editorAPI?.getMarkdown() ?? "");

/** Put the caret at the end of the paragraph whose text is `text`. */
async function caretAtEndOf(page: Page, text: string): Promise<void> {
  await page.evaluate((t) => {
    const api = (window as HarnessWindow).editorAPI;
    if (!api) throw new Error("editorAPI missing");
    for (const pos of api.findNodes("paragraph")) {
      api.setCaret(pos + 1);
      const sel = api.getSelection();
      if (sel.parentText === t) {
        api.setCaret(pos + 1 + t.length);
        return;
      }
    }
    throw new Error(`no paragraph "${t}"`);
  }, text);
}

async function caretAtStartOf(page: Page, text: string): Promise<void> {
  await page.evaluate((t) => {
    const api = (window as HarnessWindow).editorAPI;
    if (!api) throw new Error("editorAPI missing");
    for (const type of ["paragraph", "heading"]) {
      for (const pos of api.findNodes(type)) {
        api.setCaret(pos + 1);
        if (api.getSelection().parentText === t) return;
      }
    }
    throw new Error(`no textblock "${t}"`);
  }, text);
}

const MERMAID = "```mermaid\ngraph TD\n  A-->B\n```";
const DRAWING =
  "```drawing\n" +
  JSON.stringify({
    type: "excalidraw",
    version: 2,
    elements: [{ id: "a", type: "rectangle" }],
    appState: {},
    files: {},
  }) +
  "\n```";
const CODE = "```js\nconst a = 1;\n```";

// ── T-11 ─────────────────────────────────────────────────────────────────────

const BLOCKS: Array<[string, string]> = [
  ["Mermaid", MERMAID],
  ["drawing", DRAWING],
  ["code", CODE],
];

for (const [label, block] of BLOCKS) {
  test(`T-11 ArrowDown and ArrowUp move past a ${label} block`, async ({
    page,
  }) => {
    await open(page, `Above\n\n${block}\n\nBelow\n`);
    const types = await topLevelTypes(page);
    expect(types).toHaveLength(3);

    await caretAtEndOf(page, "Above");
    // Every stop on the way: a code block holds a visible caret on its
    // lines; any other block must be selected whole, never given an
    // invisible caret inside its hidden source text.
    const stops: SelectionInfo[] = [];
    const walk = async (key: string, targetIndex: number) => {
      for (let i = 0; i < 6; i++) {
        await press(page, key);
        const sel = await selection(page);
        stops.push(sel);
        if (sel.topIndex === targetIndex && sel.type === "text") return sel;
      }
      return selection(page);
    };

    let sel = await walk("ArrowDown", 2);
    expect(sel.type).toBe("text");
    expect(sel.parentText).toBe("Below");

    sel = await walk("ArrowUp", 0);
    expect(sel.type).toBe("text");
    expect(sel.parentText).toBe("Above");

    const hiddenCarets = stops.filter(
      (s) => s.topIndex === 1 && s.type === "text" && s.parent !== "codeBlock",
    );
    expect(hiddenCarets).toEqual([]);
  });
}

test("T-11 a Mermaid block as the first block is reachable with ArrowUp", async ({
  page,
}) => {
  await open(page, `${MERMAID}\n\nBelow\n`);
  await caretAtStartOf(page, "Below");
  await press(page, "ArrowUp");
  const sel = await selection(page);
  expect(sel.topIndex).toBe(0);
  expect(["node", "gapcursor"]).toContain(sel.type);
  if (sel.type === "node") expect(sel.node).toBe("mermaid");

  // A further ArrowUp reaches a caret position above it (gap cursor).
  await press(page, "ArrowUp");
  const above = await selection(page);
  expect(above.type).toBe("gapcursor");
  expect(above.from).toBe(0);
});

test("T-11 a caret position exists between two adjacent code blocks", async ({
  page,
}) => {
  await open(page, `${CODE}\n\n\`\`\`js\nconst b = 2;\n\`\`\`\n`);
  // The trailing-paragraph plugin adds an empty paragraph at the end.
  expect((await topLevelTypes(page)).slice(0, 2)).toEqual([
    "codeBlock",
    "codeBlock",
  ]);
  // Caret at the end of the first code block, then ArrowDown.
  await page.evaluate(() => {
    const api = (window as HarnessWindow).editorAPI;
    if (!api) throw new Error("editorAPI missing");
    const [first] = api.findNodes("codeBlock");
    api.setCaret(first + 1 + "const a = 1;".length);
  });
  await press(page, "ArrowDown");
  const sel = await selection(page);
  expect(sel.type).toBe("gapcursor");
  await expect(page.locator(".ProseMirror-gapcursor")).toHaveCount(1);
  // Typing at the gap creates a paragraph between the blocks.
  await typeText(page, "between");
  expect((await topLevelTypes(page)).slice(0, 3)).toEqual([
    "codeBlock",
    "paragraph",
    "codeBlock",
  ]);
});

// ── T-12 ─────────────────────────────────────────────────────────────────────

// A data URI loads without the extension host resolving a workspace path.
const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const IMAGE_MD = `Intro\n\n![alt text](${PIXEL})\n\nOutro\n`;

async function caretAfterImage(page: Page): Promise<void> {
  await page.evaluate(() => {
    const api = (window as HarnessWindow).editorAPI;
    if (!api) throw new Error("editorAPI missing");
    const [img] = api.findNodes("image");
    api.setCaret(img + 1);
  });
}

test("T-12 Backspace after an image selects it visibly, then deletes it", async ({
  page,
}) => {
  await open(page, IMAGE_MD);
  await caretAfterImage(page);
  await press(page, "Backspace");
  const sel = await selection(page);
  expect(sel.type).toBe("node");
  expect(sel.node).toBe("image");

  // ProseMirror adds hidden `img.ProseMirror-separator` elements around
  // inline nodes, so name the real image.
  const img = page.locator(".markdown-editor img.markdown-image").first();
  const outline = await img.evaluate((el) => {
    // The outline may sit on the image or on its node-view wrapper.
    const candidates = [el, el.closest(".ProseMirror-selectednode")];
    for (const c of candidates) {
      if (!c) continue;
      const s = getComputedStyle(c);
      if (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) {
        return s.outlineStyle;
      }
    }
    return "none";
  });
  expect(outline).not.toBe("none");

  await press(page, "Backspace");
  await expect(page.locator(".markdown-editor img.markdown-image")).toHaveCount(
    0,
  );
  expect(await markdown(page)).not.toContain("alt text");
});

test("T-12 Enter on a selected image inserts a paragraph after it", async ({
  page,
}) => {
  await open(page, IMAGE_MD);
  await caretAfterImage(page);
  await press(page, "Backspace");
  expect((await selection(page)).node).toBe("image");

  await press(page, "Enter");
  await typeText(page, "after image");
  const md = await markdown(page);
  expect(md).toContain("![alt text](data:image/png");
  expect(md).toMatch(/\)\n\nafter image/);
  expect(md.indexOf("after image")).toBeGreaterThan(md.indexOf("alt text"));
});

// ── T-20 ─────────────────────────────────────────────────────────────────────

test("T-20 Backspace right after `# ` autoformat restores the typed text", async ({
  page,
}) => {
  await open(page, "Start\n");
  await caretAtEndOf(page, "Start");
  await press(page, "Enter");
  await typeText(page, "# ");
  expect((await selection(page)).parent).toBe("heading");

  await press(page, "Backspace");
  const sel = await selection(page);
  expect(sel.parent).toBe("paragraph");
  expect(sel.parentText).toBe("# ");
});

test("T-20 Backspace at the start of a heading makes it a paragraph first", async ({
  page,
}) => {
  await open(page, "Previous paragraph\n\n## Title\n");
  await caretAtStartOf(page, "Title");
  expect((await selection(page)).parent).toBe("heading");

  await press(page, "Backspace");
  // (A trailing empty paragraph may follow; the plugin keeps one at the end.)
  expect((await topLevelTypes(page)).slice(0, 2)).toEqual([
    "paragraph",
    "paragraph",
  ]);
  const sel = await selection(page);
  expect(sel.parent).toBe("paragraph");
  expect(sel.parentText).toBe("Title");
  expect(sel.topIndex).toBe(1);

  // A second Backspace then joins as usual.
  await press(page, "Backspace");
  expect((await selection(page)).parentText).toBe("Previous paragraphTitle");
});
