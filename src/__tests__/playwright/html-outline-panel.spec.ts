import { test, expect, type Page, type FrameLocator } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { parseHtmlOutline } from "../../editor/htmlOutlineModel";
import { buildPreviewDocument } from "../../editor/htmlOutlinePreviewHtml";

/**
 * Spec 158: the HTML outline panel bundle with the demo deck fixture. The
 * outline and the preview page come from the host's own functions, sent the
 * way the host sends them (`htmlOutlineLoad`).
 */
const PAGE_URL = "/html-outline.html";
const DECK = fs.readFileSync(
  path.resolve(__dirname, "../fixtures/html-outline-deck.html"),
  "utf8",
);

function loadMessage(
  source: string,
  version = 1,
  extra: Record<string, unknown> = {},
) {
  const parsed = parseHtmlOutline(source);
  return {
    type: "htmlOutlineLoad",
    version,
    fileName: "deck.html",
    outline: parsed.outline,
    previewHtml: buildPreviewDocument(source, parsed, { nonce: "n" }),
    prefs: { editOnSlide: true, showEditableHints: true, showOutline: true },
    ...extra,
  };
}

async function send(page: Page, msg: Record<string, unknown>) {
  await page.evaluate((m) => {
    window.dispatchEvent(new MessageEvent("message", { data: m }));
  }, msg);
}

async function posted(page: Page, type: string) {
  return page.evaluate(
    (t) =>
      (
        (window as unknown as { __posted: Array<{ type: string }> }).__posted ??
        []
      ).filter((m) => m.type === t),
    type,
  );
}

async function open(page: Page, source = DECK): Promise<FrameLocator> {
  await page.setViewportSize({ width: 1400, height: 820 });
  await page.goto(PAGE_URL);
  await expect.poll(() => posted(page, "htmlOutlineReady")).toHaveLength(1);
  await send(page, loadMessage(source));
  const frame = page.frameLocator(".ho-preview-frame");
  await expect(frame.locator("h1").first()).toBeAttached();
  // The deck is past HTML_OUTLINE_COLLAPSE_THRESHOLD, so groups start folded.
  await page.getByRole("button", { name: "Expand all groups" }).click();
  return frame;
}

/**
 * Shaped like decks that update the hash with replaceState but never listen
 * for hashchange; they navigate by keyboard and buttons.
 */
function keyboardDeck(): string {
  const slides = [1, 2, 3, 4]
    .map(
      (n) =>
        `<section class="slide${n === 1 ? " active" : ""}"><h1>Heading ${n}</h1><p>Body of slide ${n}</p><footer>Footer ${n}</footer></section>`,
    )
    .join("");
  return `<!doctype html><html><head><style>.slide{display:none}.slide.active{display:block}</style></head><body>${slides}<script>
const s=[...document.querySelectorAll('.slide')];let cur=Math.max(0,(parseInt(location.hash.slice(1),10)||1)-1);
function show(n){cur=Math.max(0,Math.min(s.length-1,n));s.forEach((e,i)=>e.classList.toggle('active',i===cur));history.replaceState(null,'','#'+(cur+1));}
addEventListener('keydown',e=>{if(e.key==='ArrowRight')show(cur+1);if(e.key==='ArrowLeft')show(cur-1);});show(cur);
</script></body></html>`;
}

test.describe("HTML outline panel @smoke", () => {
  test("lists one group per slide, titled by its heading", async ({ page }) => {
    await open(page);
    const slides = (DECK.match(/<section class="slide/g) ?? []).length;
    await expect(page.locator(".ho-group[data-kind='slide']")).toHaveCount(
      slides,
    );
    await expect(page.locator(".ho-group-title").first()).toHaveText(
      "Document",
    );
    await expect(page.locator(".ho-count")).toHaveText(
      /^\d+ slides, \d+ fields$/,
    );
  });

  test("typing patches the preview in place and sends one minimal edit", async ({
    page,
  }) => {
    const frame = await open(page);
    const heading = page
      .locator(".ho-group[data-kind='slide']")
      .nth(1)
      .locator("textarea")
      .nth(1);
    const before = await heading.inputValue();
    await heading.click();
    await heading.fill(`${before} Edited`);
    await expect(frame.locator(".slide").nth(1)).toContainText(
      `${before} Edited`,
    );
    await expect.poll(() => posted(page, "htmlOutlineEdit")).toHaveLength(1);
    const [edit] = (await posted(page, "htmlOutlineEdit")) as unknown as Array<{
      version: number;
      edits: Array<{ before: string; after: string }>;
    }>;
    expect(edit.version).toBe(1);
    expect(edit.edits).toEqual([
      expect.objectContaining({ before, after: `${before} Edited` }),
    ]);
  });

  test("focusing a field shows its slide and highlights its text", async ({
    page,
  }) => {
    const frame = await open(page);
    const sixth = page.locator(".ho-group[data-kind='slide']").nth(5);
    await sixth.locator("textarea").first().focus();
    await expect(frame.locator(".slide").nth(5)).toHaveClass(/active/);
    await expect(frame.locator("[data-flow-outline-hl]")).toHaveCount(1);
    await expect(
      frame.locator(".slide").nth(5).locator("[data-flow-outline-hl]"),
    ).toBeVisible();
  });

  test("clicking a footer field on the last slide shows that slide", async ({
    page,
  }) => {
    const frame = await open(page);
    const groups = page.locator(".ho-group[data-kind='slide']");
    const last = groups.nth((await groups.count()) - 1);
    await last.locator("textarea").last().scrollIntoViewIfNeeded();
    await last.locator("textarea").last().click();
    await expect(frame.locator(".slide").last()).toHaveClass(/active/);
  });

  test("a deck that reads #N only at load is stepped with the arrow keys", async ({
    page,
  }) => {
    const deck = keyboardDeck();
    const frame = await open(page, deck);
    const groups = page.locator(".ho-group[data-kind='slide']");
    await groups.nth(3).locator("textarea").last().click();
    await expect(frame.locator(".slide").nth(3)).toHaveClass(/active/);
    await expect(frame.locator(".slide.active")).toHaveCount(1);
    await groups.nth(1).locator("textarea").first().click();
    await expect(frame.locator(".slide").nth(1)).toHaveClass(/active/);
    await expect(frame.locator(".slide.active")).toHaveCount(1);
  });

  test("Previous and Next slide buttons move a keyboard-only deck and show where you are", async ({
    page,
  }) => {
    const frame = await open(page, keyboardDeck());
    const label = page.locator(".ho-slide-label");
    const prev = page.getByRole("button", { name: "Previous slide" });
    const next = page.getByRole("button", { name: "Next slide" });
    await expect(label).toHaveText("Slide 1 of 4");
    await expect(prev).toBeDisabled();
    await next.click();
    await expect(frame.locator(".slide").nth(1)).toHaveClass(/active/);
    await expect(label).toHaveText("Slide 2 of 4");
    await next.click();
    await next.click();
    await expect(frame.locator(".slide").nth(3)).toHaveClass(/active/);
    await expect(label).toHaveText("Slide 4 of 4");
    await expect(next).toBeDisabled();
    await prev.click();
    await expect(frame.locator(".slide").nth(2)).toHaveClass(/active/);
    await expect(frame.locator(".slide.active")).toHaveCount(1);
  });

  test("the slide label follows a deck moved from inside the preview", async ({
    page,
  }) => {
    const frame = await open(page, keyboardDeck());
    await frame.locator("body").evaluate((body) => {
      body.ownerDocument.defaultView?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight" }),
      );
    });
    await expect(page.locator(".ho-slide-label")).toHaveText("Slide 2 of 4");
  });

  test("Save lights up while the file has unsaved changes and saves on click", async ({
    page,
  }) => {
    await open(page);
    const save = page.getByRole("button", { name: "Save", exact: true });
    await expect(save).toBeDisabled();
    await send(page, { ...loadMessage(DECK, 2, {}), dirty: true });
    await expect(save).toBeEnabled();
    await save.click();
    await expect
      .poll(() => posted(page, "htmlOutlineEdit"))
      .toEqual([expect.objectContaining({ edits: [], save: true })]);
    await send(page, loadMessage(DECK, 3, { dirty: false }));
    await expect(save).toBeDisabled();
  });

  test("typing alone makes Save available, and Save waits for the edit to reach the file", async ({
    page,
  }) => {
    await open(page);
    const save = page.getByRole("button", { name: "Save", exact: true });
    const field = page.locator("textarea").first();
    await field.click();
    await field.fill("Changed title");
    await expect(save).toBeEnabled();
    await save.click();
    await expect.poll(() => posted(page, "htmlOutlineEdit")).toHaveLength(1);
    // The save is held back until the host has answered the edit.
    expect(await posted(page, "htmlOutlineEdit")).toHaveLength(1);
    // The host answers with the file as it is after the edit.
    const first = parseHtmlOutline(DECK).outline.groups[0].blocks[0].fields[0];
    const edited = DECK.replace(`>${first.text}<`, ">Changed title<");
    expect(edited).not.toBe(DECK);
    await send(page, loadMessage(edited, 2, { dirty: true }));
    await expect.poll(() => posted(page, "htmlOutlineEdit")).toHaveLength(2);
    const sent = (await posted(page, "htmlOutlineEdit")) as unknown as Array<{
      save?: boolean;
    }>;
    expect(sent[0].save).toBeUndefined();
    expect(sent[1].save).toBe(true);
  });

  test("Open in browser asks the host to save and open the page", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("button", { name: "Open in browser" }).click();
    await expect
      .poll(() => posted(page, "htmlOutlineOpen"))
      .toEqual([expect.objectContaining({ as: "browser" })]);
  });

  test("Save to Git asks for a message, then sends it", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Save to Git" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Commit message").fill("docs: update deck");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect
      .poll(() => posted(page, "triggerGitSync"))
      .toEqual([
        expect.objectContaining({ commitMessage: "docs: update deck" }),
      ]);
  });

  test("a space typed at the end of a field survives the host's trimmed reload", async ({
    page,
  }) => {
    await open(page);
    const field = page
      .locator(".ho-group[data-kind='slide']")
      .nth(1)
      .locator("textarea")
      .nth(1);
    const before = await field.inputValue();
    await field.click();
    await field.pressSequentially(" X ");
    await expect.poll(() => posted(page, "htmlOutlineEdit")).toHaveLength(1);
    await send(
      page,
      loadMessage(DECK.replace(`>${before}<`, `>${before} X<`), 2),
    );
    await page.waitForTimeout(150);
    expect(await field.inputValue()).toBe(`${before} X `);
  });

  test("the toolbar starts with Save, then Save to Git", async ({ page }) => {
    await open(page);
    const names = await page
      .locator(".ui-panel-shell-actions button")
      .evaluateAll((els) =>
        els.map((e) => e.getAttribute("aria-label") ?? e.textContent?.trim()),
      );
    expect(names[0]).toMatch(/^Save/);
    expect(names[1]).toBe("Save to Git");
  });

  test("dragging the divider resizes the outline; double-click resets it", async ({
    page,
  }) => {
    await open(page);
    const outline = page.locator(".ho-outline");
    const splitter = page.getByRole("separator", {
      name: "Resize outline and preview",
    });
    const before = (await outline.boundingBox())!.width;
    const box = (await splitter.boundingBox())!;
    const y = box.y + 100;
    await page.mouse.move(box.x, y);
    await page.mouse.down();
    await page.mouse.move(box.x - 120, y, { steps: 5 });
    await page.mouse.up();
    const after = (await outline.boundingBox())!.width;
    expect(after).toBeGreaterThan(before + 80);
    await splitter.dispatchEvent("dblclick");
    expect(
      Math.abs((await outline.boundingBox())!.width - before),
    ).toBeLessThan(2);
    await splitter.focus();
    await page.keyboard.press("ArrowLeft");
    expect((await outline.boundingBox())!.width).toBeGreaterThan(before + 20);
  });

  test("Collapse all and Expand all fold every group", async ({ page }) => {
    await open(page);
    const groups = page.locator(".ho-group[data-kind='slide']");
    await page.getByRole("button", { name: "Collapse all groups" }).click();
    await expect(page.locator(".ho-group[open]")).toHaveCount(0);
    await page.getByRole("button", { name: "Expand all groups" }).click();
    await expect(page.locator(".ho-group:not([open])")).toHaveCount(0);
    expect(await groups.count()).toBeGreaterThan(1);
  });

  test("the title of the slide being edited stays pinned above its fields", async ({
    page,
  }) => {
    await open(page);
    await page.setViewportSize({ width: 1400, height: 360 });
    const outline = page.locator(".ho-outline");
    const group = page.locator(".ho-group[data-kind='slide']").nth(3);
    const fields = group.locator("textarea");
    await fields.nth((await fields.count()) - 1).focus();
    const title = group.locator(".ho-group-title");
    const [titleBox, outlineBox] = await Promise.all([
      title.boundingBox(),
      outline.boundingBox(),
    ]);
    if (!titleBox || !outlineBox) throw new Error("no layout");
    expect(Math.abs(titleBox.y - outlineBox.y)).toBeLessThan(2);
    await expect(title).toBeInViewport();
  });

  test("clicking text in the preview puts the caret in the slide, not in the field", async ({
    page,
  }) => {
    const frame = await open(page);
    const second = page.locator(".ho-group[data-kind='slide']").nth(1);
    await second.locator("textarea").first().focus();
    const h1 = frame.locator(".slide").nth(1).locator("h1");
    await expect(h1).toBeVisible();
    await page.locator(".ho-filter").focus();
    await h1.click({ position: { x: 12, y: 12 } });
    await expect(h1.locator("[data-flow-outline-hl]")).toHaveAttribute(
      "contenteditable",
      "plaintext-only",
    );
    expect(
      await page.evaluate(() => document.activeElement?.id ?? ""),
    ).not.toMatch(/^ho-field-\d+$/);
    // The deck's own click-to-advance did not run.
    await expect(frame.locator(".slide").nth(1)).toHaveClass(/active/);
  });

  test("text-only reloads patch the preview; a notice is shown", async ({
    page,
  }) => {
    const frame = await open(page);
    const parsed = parseHtmlOutline(DECK);
    const bodyAt = DECK.indexOf("<body");
    const seg = parsed.segments.find(
      (s) => s.start > bodyAt && s.display.length > 12 && !s.multiline,
    );
    if (!seg) throw new Error("no segment");
    const changed =
      DECK.slice(0, seg.start) + "Patched from the file" + DECK.slice(seg.end);
    const msg = loadMessage(changed, 2, {
      notice: "Your last change was not applied.",
    }) as Record<string, unknown>;
    delete msg.previewHtml;
    await send(page, msg);
    await expect(frame.locator("body")).toContainText("Patched from the file");
    await expect(page.locator(".ho-notice")).toContainText("not applied");
  });

  test("the filter narrows fields and says when nothing matches", async ({
    page,
  }) => {
    await open(page);
    const filter = page.getByRole("searchbox", { name: "Filter fields" });
    await filter.fill("zzzz-no-such-text");
    await expect(page.getByText("No text matches")).toBeVisible();
    await page.getByRole("button", { name: "Clear filter" }).click();
    await expect(page.locator(".ho-group").first()).toBeVisible();
  });

  test("a page without text shows the empty state", async ({ page }) => {
    await page.goto(PAGE_URL);
    await expect.poll(() => posted(page, "htmlOutlineReady")).toHaveLength(1);
    await send(
      page,
      loadMessage("<html><body><script>1</script></body></html>"),
    );
    await expect(page.getByText("No editable text")).toBeVisible();
  });
});

/** Spec 163: typing on the slide. */
function typingDeck(): string {
  return `<!doctype html><html><head><style>.slide{display:none}.slide.active{display:block}</style></head><body>
<section class="slide active"><h1>Heading one</h1><p id="mixed">Hello <em>big</em> world</p><p id="plain">Second line</p><pre id="code">a\nb</pre><nav id="chips"><a href="#x">Alpha one</a> <a href="#y">Beta</a></nav></section>
<section class="slide"><h1>Heading two</h1></section>
<script>
const s=[...document.querySelectorAll('.slide')];let cur=0;
addEventListener('keydown',e=>{if(e.key==='ArrowRight'){cur=Math.min(s.length-1,cur+1);s.forEach((x,i)=>x.classList.toggle('active',i===cur));}});
</script></body></html>`;
}

test.describe("HTML outline panel: typing on the slide (spec 163)", () => {
  const field = (page: Page, text: string) =>
    page.locator("textarea").filter({ hasText: text }).first();
  const edits = async (page: Page) =>
    (await posted(page, "htmlOutlineEdit")) as unknown as Array<{
      edits: Array<{ before: string; after: string }>;
    }>;

  test("click into slide text, type: field and edit message carry it", async ({
    page,
  }) => {
    const frame = await open(page, typingDeck());
    const p = frame.locator("#plain");
    await p.click();
    await page.keyboard.press("End");
    await page.keyboard.type("!");
    await expect(p).toHaveText("Second line!");
    await expect(field(page, "Second line")).toHaveValue("Second line!");
    await expect
      .poll(async () => (await edits(page)).length)
      .toBeGreaterThan(0);
    const last = (await edits(page)).at(-1)!;
    expect(last.edits[0]).toEqual(
      expect.objectContaining({ before: "Second line", after: "Second line!" }),
    );
    // The side field was not focused by the click.
    await expect(field(page, "Second line")).not.toBeFocused();
  });

  test("Enter is blocked, Enter inside pre inserts a newline", async ({
    page,
  }) => {
    const frame = await open(page, typingDeck());
    await frame.locator("#plain").click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await expect(frame.locator("#plain")).toHaveText("Second line");
    await frame.locator("#code").click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await expect
      .poll(() =>
        frame
          .locator("#code")
          .evaluate((e) => (e.textContent ?? "").split("\n").length),
      )
      .toBe(3);
  });

  test("the box holds only the clicked text, and its field is marked selected", async ({
    page,
  }) => {
    const frame = await open(page, typingDeck());
    const mixed = frame.locator("#mixed");
    await mixed.click({ position: { x: 2, y: 5 } });
    const box = mixed.locator("> [data-flow-outline-hl]");
    await expect(box).toHaveText("Hello");
    await expect(box).toHaveAttribute("contenteditable", "plaintext-only");
    await expect(mixed).not.toHaveAttribute("contenteditable", /.+/);
    await expect(page.locator(".ho-field[data-current] textarea")).toHaveValue(
      "Hello",
    );
    // The side field is marked, not focused: the caret stays on the slide.
    await expect(field(page, "Hello")).not.toBeFocused();
  });

  test("select all and type replaces just that text; the spaces around it stay", async ({
    page,
  }) => {
    const frame = await open(page, typingDeck());
    const mixed = frame.locator("#mixed");
    await mixed.click({ position: { x: 2, y: 5 } });
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Bye");
    await expect(mixed).toHaveText("Bye big world");
    await expect(mixed.locator("em")).toHaveText("big");
    await expect(page.locator(".ho-field[data-current] textarea")).toHaveValue(
      "Bye",
    );
    await expect
      .poll(async () => (await edits(page)).at(-1)?.edits[0])
      .toEqual(expect.objectContaining({ before: "Hello", after: "Bye" }));
  });

  test("an emptied link chip gets its text back on leaving and stays editable", async ({
    page,
  }) => {
    const frame = await open(page, typingDeck());
    const chip = frame.locator("#chips a").first();
    await chip.click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Gamma");
    await expect(chip).toHaveText("Gamma");
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Backspace");
    await expect(chip.locator("[data-flow-outline-empty]")).toHaveCount(1);
    await frame.locator("#plain").click();
    await expect(chip).toHaveText("Gamma");
    expect(
      (await edits(page)).flatMap((b) => b.edits).some((e) => e.after === ""),
    ).toBe(false);
    // Still a text you can click into and type in.
    await chip.click();
    await page.keyboard.press("End");
    await page.keyboard.type("!");
    await expect(chip).toHaveText("Gamma!");
    await expect(frame.locator("#chips a").nth(1)).toHaveText("Beta");
    // The link was not followed.
    expect(await frame.locator("body").evaluate(() => location.hash)).toBe("");
  });

  test("Home and End stay in the box, even inside a chip", async ({ page }) => {
    const frame = await open(page, typingDeck());
    const chip = frame.locator("#chips a").first();
    await chip.click({ position: { x: 3, y: 5 } });
    await page.keyboard.press("End");
    await page.keyboard.type("!");
    await expect(chip).toHaveText("Alpha one!");
    await page.keyboard.press("Home");
    await page.keyboard.type("<");
    await expect(chip).toHaveText("<Alpha one!");
    await page.keyboard.press("Shift+End");
    await page.keyboard.type("X");
    await expect(chip).toHaveText("<X");
    await expect(frame.locator("#chips a").nth(1)).toHaveText("Beta");
  });

  test("keys do not reach the deck; Esc reverts; Tab selects the next text", async ({
    page,
  }) => {
    const frame = await open(page, typingDeck());
    const p = frame.locator("#plain");
    await p.click();
    await page.keyboard.press("End");
    await page.keyboard.press("ArrowRight");
    await expect(frame.locator(".slide").first()).toHaveClass(/active/);
    await page.keyboard.type("XY");
    await expect(p).toHaveText("Second lineXY");
    await page.keyboard.press("Escape");
    await expect(p).toHaveText("Second line");
    await expect(field(page, "Second line")).toHaveValue("Second line");
    const mixed = frame.locator("#mixed");
    await mixed.click({ position: { x: 2, y: 5 } });
    await page.keyboard.press("Home");
    // Backspace at the start of the box never reaches the text before it.
    await page.keyboard.press("Backspace");
    await expect(mixed).toHaveText("Hello big world");
    await page.keyboard.press("Tab");
    await page.keyboard.type("Z");
    await expect(mixed.locator("em")).toHaveText("Z");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Escape");
    await expect(mixed).toHaveText("Hello Z world");
    await page.keyboard.press("Shift+Tab");
    await expect(mixed.locator("em [data-flow-outline-hl]")).toBeFocused();
  });

  test("a field picked in the outline boxes only its text on the slide", async ({
    page,
  }) => {
    const frame = await open(page, typingDeck());
    await field(page, "world").focus();
    const box = frame.locator("[data-flow-outline-hl]");
    await expect(box).toHaveCount(1);
    await expect(box).toHaveText("world");
    await expect(frame.locator("#mixed")).not.toHaveAttribute(
      "data-flow-outline-hl",
      /.*/,
    );
  });

  test("typing in a field keeps the spaces around its text on the slide", async ({
    page,
  }) => {
    const frame = await open(page, typingDeck());
    await field(page, "Hello").fill("Hi");
    await expect(frame.locator("#mixed")).toHaveText("Hi big world");
    await field(page, "world").fill("there");
    await expect(frame.locator("#mixed")).toHaveText("Hi big there");
  });

  test("a field emptied and left shows its text again, on the slide too; no empty edit", async ({
    page,
  }) => {
    const frame = await open(page, typingDeck());
    const f = field(page, "Second line");
    await f.fill("");
    await page.locator(".ho-filter").focus();
    await expect(f).toHaveValue("Second line");
    await expect(frame.locator("#plain")).toHaveText("Second line");
    expect(
      (await edits(page)).flatMap((b) => b.edits).some((e) => e.after === ""),
    ).toBe(false);
  });

  test("Cmd/Ctrl+S and Cmd/Ctrl+Z on the slide post save and undo", async ({
    page,
  }) => {
    const frame = await open(page, typingDeck());
    await frame.locator("#plain").click();
    await page.keyboard.press("End");
    await page.keyboard.type("!");
    await page.keyboard.press("ControlOrMeta+z");
    await expect
      .poll(() => posted(page, "htmlOutlineUndo"))
      .toEqual([expect.objectContaining({ redo: false })]);
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect
      .poll(async () => (await posted(page, "htmlOutlineUndo")).length)
      .toBe(2);
    await page.keyboard.press("ControlOrMeta+s");
    await expect
      .poll(async () =>
        (await posted(page, "htmlOutlineEdit")).filter(
          (m) => (m as { save?: boolean }).save,
        ),
      )
      .toHaveLength(1);
  });
});

test.describe("HTML outline panel: header toggles (spec 163)", () => {
  const toggle = (page: Page, name: string) =>
    page.getByRole("button", { name });

  test("edit off: a click selects and focuses the side field, no caret on the slide", async ({
    page,
  }) => {
    const frame = await open(page, typingDeck());
    const edit = toggle(page, "Edit text on the slide");
    await expect(edit).toHaveAttribute("aria-pressed", "true");
    await edit.click();
    await expect(edit).toHaveAttribute("aria-pressed", "false");
    await expect(toggle(page, "Show editable text")).toBeDisabled();
    expect(await posted(page, "htmlOutlinePref")).toEqual([
      expect.objectContaining({ key: "editOnSlide", value: false }),
    ]);
    const p = frame.locator("#plain");
    await p.click();
    await expect(p).not.toHaveAttribute("contenteditable", /.+/);
    await expect(p.locator("[contenteditable]")).toHaveCount(0);
    await expect(
      page.locator("textarea").filter({ hasText: "Second line" }).first(),
    ).toBeFocused();
  });

  test("Show editable text toggles the hints and is remembered", async ({
    page,
  }) => {
    const frame = await open(page, typingDeck());
    const hovered = () =>
      frame
        .locator("body")
        .evaluate(() =>
          (
            CSS as unknown as { highlights: Map<string, unknown> }
          ).highlights.has("flow-outline-hover"),
        );
    // Hovering a text tints just that text (no change to the page's DOM).
    await frame.locator("#plain").hover();
    await expect.poll(hovered).toBe(true);
    await expect(frame.locator("[data-flow-outline-hl]")).toHaveCount(0);
    const hints = toggle(page, "Show editable text");
    await expect(hints).toHaveAttribute("aria-pressed", "true");
    await hints.click();
    await expect(hints).toHaveAttribute("aria-pressed", "false");
    expect(await posted(page, "htmlOutlinePref")).toEqual([
      expect.objectContaining({ key: "showEditableHints", value: false }),
    ]);
    await frame.locator("#mixed").hover({ position: { x: 2, y: 5 } });
    await frame.locator("#plain").hover();
    await expect.poll(hovered).toBe(false);
  });

  test("remembered toggles from the host are applied on load", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1400, height: 820 });
    await page.goto(PAGE_URL);
    await expect.poll(() => posted(page, "htmlOutlineReady")).toHaveLength(1);
    await send(
      page,
      loadMessage(typingDeck(), 1, {
        prefs: {
          editOnSlide: false,
          showEditableHints: true,
          showOutline: false,
        },
      }),
    );
    await expect(toggle(page, "Edit text on the slide")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(page.locator(".ho-body")).toHaveAttribute(
      "data-outline",
      "false",
    );
    await expect(page.locator(".ho-outline")).toBeHidden();
  });

  test("the outline is closed by default, sits right of the preview, and the preview can't be hidden", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1400, height: 820 });
    await page.goto(PAGE_URL);
    await expect.poll(() => posted(page, "htmlOutlineReady")).toHaveLength(1);
    await send(page, loadMessage(typingDeck(), 1, { prefs: undefined }));
    await expect(page.locator(".ho-outline")).toBeHidden();
    await expect(page.locator(".ho-preview")).toBeVisible();
    await expect(toggle(page, "Hide preview")).toHaveCount(0);
    await expect(toggle(page, "Show preview")).toHaveCount(0);
    await toggle(page, "Show outline").click();
    const outline = page.locator(".ho-outline");
    await expect(outline).toBeVisible();
    const [o, p] = await Promise.all([
      outline.boundingBox(),
      page.locator(".ho-preview").boundingBox(),
    ]);
    expect(o!.x).toBeGreaterThan(p!.x);
  });

  test("Hide outline gives the preview the panel", async ({ page }) => {
    const frame = await open(page, typingDeck());
    await toggle(page, "Hide outline").click();
    await expect(page.locator(".ho-outline")).toBeHidden();
    await expect(page.locator(".ho-splitter")).toHaveCount(0);
    await expect(frame.locator("#plain")).toBeVisible();
    expect(await posted(page, "htmlOutlinePref")).toEqual([
      expect.objectContaining({ key: "showOutline", value: false }),
    ]);
    await toggle(page, "Show outline").click();
    await expect(page.locator(".ho-outline")).toBeVisible();
  });

  test("Full screen posts on / off and hides the outline without changing the remembered choice", async ({
    page,
  }) => {
    await open(page, typingDeck());
    await toggle(page, "Full screen").click();
    await expect(page.locator(".ho-outline")).toBeHidden();
    await expect(toggle(page, "Hide outline")).toBeDisabled();
    await toggle(page, "Exit full screen").click();
    await expect(page.locator(".ho-outline")).toBeVisible();
    expect(
      (await posted(page, "htmlOutlineFullScreen")).map(
        (m) => (m as { on?: boolean }).on,
      ),
    ).toEqual([true, false]);
    expect(await posted(page, "htmlOutlinePref")).toEqual([]);
  });

  test("header buttons show the shared tooltip, like the editor toolbar", async ({
    page,
  }) => {
    await open(page, typingDeck());
    const edit = toggle(page, "Edit text on the slide");
    await expect(edit).not.toHaveAttribute("title", /.*/);
    await edit.hover();
    await expect(page.locator(".ui-tooltip")).toHaveText(
      "Edit text on the slide",
    );
    await toggle(page, "Full screen").hover();
    await expect(page.locator(".ui-tooltip")).toHaveText("Full screen");
  });
});
