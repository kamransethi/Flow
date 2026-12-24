/**
 * Spec 135 AC7 and AC8, spec 146 AC1, in the production webview bundle
 * (syntax-roundtrip harness: production extensions + getEditorMarkdownForSync).
 */

import fs from "fs";
import path from "path";
import { test, expect, Page } from "@playwright/test";

interface API {
  isReady(): boolean;
  setMarkdown(md: string): void;
  getMarkdown(): string;
  setCaret(pos: number): void;
  findNodes(typeName: string): number[];
  runTableRowAction(id: string): boolean;
  getSelection(): { parentText: string };
}
type W = Window & { editorAPI?: API };

test.beforeEach(async ({ page }) => {
  await page.goto("/syntax-roundtrip.html");
  await page.waitForFunction(
    () => (window as W).editorAPI?.isReady() === true,
    undefined,
    { timeout: 10_000 },
  );
});

async function load(page: Page, md: string) {
  await page.evaluate((m) => (window as W).editorAPI?.setMarkdown(m), md);
}
const save = (page: Page) =>
  page.evaluate(() => (window as W).editorAPI?.getMarkdown() ?? "");

const FIXTURE = [
  "---",
  "title: Fixture",
  "---",
  "",
  "snake_case and foo_bar_baz",
  "",
  "a < b and c > d",
  "",
  "AT&T and &copy; and &#169;",
  "",
  "[x] not a link",
  "",
  "2 * 3 * 4",
  "",
  "path\\to\\file",
  "",
  "line one\\",
  "line two",
  "",
  "price is $5 and $6 and <kbd>Ctrl</kbd>",
  "",
  "| Name | Age |",
  "| --- | --- |",
  "| Bob | 3 |",
  "",
  "- first",
  "- second",
  "",
  "```ts",
  "const a = 1 | 2 | 3;",
  "```",
].join("\n");

test("@roundtrip AC8: edit one word, save, byte-diff is only the edited line", async ({
  page,
}) => {
  await load(page, FIXTURE);
  const para = await page.evaluate(
    () => (window as W).editorAPI?.findNodes("paragraph")[0] ?? -1,
  );
  await page.evaluate(
    (pos) => (window as W).editorAPI?.setCaret(pos + 1),
    para,
  );
  await page.keyboard.type("X");

  const expected = FIXTURE.replace("snake_case", "Xsnake_case").split("\n");
  const actual = (await save(page)).replace(/\n$/, "").split("\n");
  // The one documented normalisation this fixture hits: table cells and
  // separator dashes are padded to the column width ("Normalised on save" in
  // .opencode/skills/flow-markdown/SKILL.md). Every other line is compared
  // byte for byte.
  const documented = (line: string | undefined) =>
    line?.startsWith("|") ? line.replace(/ +/g, " ").replace(/-+/g, "-") : line;
  const diff = expected
    .map((line, i) =>
      line === actual[i] || documented(line) === documented(actual[i])
        ? null
        : [line, actual[i]],
    )
    .filter(Boolean);
  expect(actual.length).toBe(expected.length);
  expect(diff).toEqual([]);
});

test("@roundtrip AC7: insert row above the header keeps the header", async ({
  page,
}) => {
  await load(page, "| Name | Age |\n| --- | --- |\n| Bob | 3 |");
  const header = await page.evaluate(
    () => (window as W).editorAPI?.findNodes("tableHeader")[0] ?? -1,
  );
  expect(header).toBeGreaterThan(0);
  await page.evaluate((pos) => {
    (window as W).editorAPI?.setCaret(pos + 2);
  }, header);
  const ran = await page.evaluate(() =>
    (window as W).editorAPI?.runTableRowAction("row.insertAbove"),
  );
  expect(ran).toBe(true);

  const out = (await save(page)).split("\n").filter((l) => l.trim() !== "");
  // Original header is still the header (line 1), then the separator,
  // then the new empty row directly below the separator, then Bob.
  expect(out[0].replace(/\s/g, "")).toBe("|Name|Age|");
  expect(out[1]).toMatch(/^\|\s*-+\s*\|\s*-+\s*\|$/);
  expect(out[2].replace(/\s/g, "")).toBe("|||");
  expect(out[3].replace(/\s/g, "")).toBe("|Bob|3|");
  expect(out).toHaveLength(4);

  // Re-opening gives the same header text.
  await load(page, out.join("\n"));
  expect((await save(page)).split("\n")[0].replace(/\s/g, "")).toBe(
    "|Name|Age|",
  );
});

// Fixtures can check out with CRLF on Windows; the editor compares LF text.
const MIXED = fs
  .readFileSync(
    path.join(
      __dirname,
      "../fixtures/preserve-untouched-source/mixed-large.md",
    ),
    "utf8",
  )
  .replace(/\r\n/g, "\n");

test("@roundtrip @smoke spec 146 AC1: one typed character leaves every other byte identical", async ({
  page,
}) => {
  await load(page, MIXED);
  expect(await save(page)).toBe(MIXED);

  // Type at the start of the "The quick brown fox" paragraph.
  const pos = await page.evaluate(() => {
    const api = (window as W).editorAPI;
    return api?.findNodes("paragraph") ?? [];
  });
  let target = -1;
  for (const p of pos) {
    await page.evaluate((at) => (window as W).editorAPI?.setCaret(at + 1), p);
    const text = await page.evaluate(
      () => (window as W).editorAPI?.getSelection().parentText ?? "",
    );
    if (text.startsWith("The quick brown fox")) {
      target = p;
      break;
    }
  }
  expect(target).toBeGreaterThan(0);
  await page.keyboard.type("X");

  expect(await save(page)).toBe(
    MIXED.replace("The quick brown fox", "XThe quick brown fox"),
  );
});

async function typeIntoEmptyDoc(page: Page, text: string) {
  await load(page, "");
  // Position 1 is the start of the empty document's only paragraph.
  await page.evaluate(() => (window as W).editorAPI?.setCaret(1));
  await page.keyboard.type(text);
}

test.describe("spec 148 AC12: typing a code fence", () => {
  test("```text``` on one line becomes a code block that saves as a fence", async ({
    page,
  }) => {
    await typeIntoEmptyDoc(page, "```text```");
    await expect(page.locator(".ProseMirror pre code")).toHaveText("text");
    const out = (await save(page)).trim();
    expect(out).toBe("```\ntext\n```");
    expect(out).not.toContain("\\");
  });

  test("a lone ``` and Enter makes an empty code block you can type in", async ({
    page,
  }) => {
    await typeIntoEmptyDoc(page, "```");
    await page.keyboard.press("Enter");
    await expect(page.locator(".ProseMirror pre code")).toHaveCount(1);
    await page.keyboard.type("x = 1");
    expect((await save(page)).trim()).toBe("```\nx = 1\n```");
  });

  test("``` and a space still makes a code block", async ({ page }) => {
    await typeIntoEmptyDoc(page, "```ts ");
    await page.keyboard.type("y");
    expect((await save(page)).trim()).toBe("```ts\ny\n```");
  });

  test("Backspace right after the one-line conversion gives the typed text back", async ({
    page,
  }) => {
    await typeIntoEmptyDoc(page, "```text```");
    await page.keyboard.press("Backspace");
    await expect(page.locator(".ProseMirror pre")).toHaveCount(0);
    await expect(page.locator(".ProseMirror p").first()).toHaveText(
      "```text```",
    );
  });

  test("`x` still makes inline code and **bold** still makes bold", async ({
    page,
  }) => {
    await typeIntoEmptyDoc(page, "`x` and **b**");
    await expect(page.locator(".ProseMirror p code")).toHaveText("x");
    await expect(page.locator(".ProseMirror p strong")).toHaveText("b");
    expect((await save(page)).trim()).toBe("`x` and **b**");
  });
});
