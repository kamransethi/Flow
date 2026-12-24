// Writing: quick insert, tables, selection toolbar, find, alerts, code, images, links.
async function scrollTo(f, sel, nth = 0) {
  await f.locator(sel).nth(nth).scrollIntoViewIfNeeded();
}

const NOIMG = "img:not(.ProseMirror-separator)";

exports.run = async (L) => {
  // ---- Note management doc: tables, selection toolbar, find
  let s = await L.launch(
    "note-management.md",
    { "flow.showSelectionToolbar": true },
    { minimal: true, h: 940 },
  );
  let win = s.win;
  try {
    const f = await L.editorFrame(win);

    // Table context menu
    await scrollTo(f, "table td", 5);
    const cell = await L.box(f, "table td", 5);
    await win.mouse.click(cell.x + 20, cell.y + 12, { button: "right" });
    await win.waitForTimeout(700);
    const menu = await L.box(f, "[role=menu]");
    await L.annotate(win, [
      {
        rect: menu,
        text: "Right-click a cell: cut, copy, paste, then insert or delete rows and columns",
      },
    ]);
    await L.shot(
      win,
      "table-context-menu",
      L.union([await L.box(f, 'table:has(td:has-text("REQ-01"))'), menu], 24),
    );
    await L.clearAnnotations(win);
    await win.keyboard.press("Escape");

    // Table overview
    const REQ = 'table:has(td:has-text("REQ-01"))';
    await f
      .locator(REQ)
      .first()
      .evaluate((t) => t.scrollIntoView({ block: "center" }));
    await win.waitForTimeout(500);
    const table = await L.box(f, REQ);
    await L.annotate(win, [
      {
        rect: table,
        text: "A real table: Tab moves between cells, drag to reorder",
      },
    ]);
    await L.shot(win, "table-editing", L.union([table], 40));
    await L.clearAnnotations(win);

    // Selection toolbar
    const goal = f.locator("p", { hasText: "Cut the time" }).first();
    await goal.evaluate((p) => p.scrollIntoView({ block: "center" }));
    await win.waitForTimeout(400);
    await goal.click({ clickCount: 3 });
    await win.waitForTimeout(900);
    const bar = await L.box(f, ".floating-formatting-bar", 0).catch(() => null);
    if (bar) {
      await L.annotate(win, [
        {
          rect: bar,
          text: "Select text and formatting and AI actions float above it",
        },
      ]);
      await L.shot(win, "selection-toolbar", L.union([bar, await L.box(f, "p:has-text('Cut the time')")], 40));
      await L.clearAnnotations(win);
    } else {
      console.log("no floating bar");
    }

    // Find bar
    await win.keyboard.press("Escape");
    await win.keyboard.press("ArrowRight"); // drop the selection, so its toolbar closes
    await win.keyboard.press("Meta+f");
    await win.waitForTimeout(500);
    await win.keyboard.type("tags");
    await win.keyboard.press("Enter");
    await win.waitForTimeout(600);
    // The current match is a selection, which opens the selection toolbar over the page.
    await f.addStyleTag({ content: ".floating-formatting-bar{display:none!important}" });
    const find = await L.box(f, ".ui-find-bar");
    await L.annotate(win, [
      {
        rect: find,
        text: "Find and replace: match count, case, whole word, regex",
      },
    ]);
    await L.shot(
      win,
      "find-replace",
      L.union([find, { x: 0, y: find.y - 10, width: 9999, height: 560 }]),
    );
    await L.clearAnnotations(win);
  } finally {
    await s.app.close();
  }

  // ---- Writing demo doc
  s = await L.launch("writing-demo.md", {}, { minimal: true, h: 940 });
  win = s.win;
  try {
    const f = await L.editorFrame(win);

    // Alerts
    await scrollTo(f, ".ProseMirror h2", 0);
    const h = await L.box(f, ".ProseMirror h2", 0);
    const note = await L.box(
      f,
      "blockquote, .markdown-alert, [class*=alert]",
      0,
    ).catch(() => null);
    await L.annotate(win, [
      {
        rect: note || h,
        text: "GitHub-style alerts: Note, Tip, Important, Warning, Caution",
      },
    ]);
    await L.shot(
      win,
      "alerts",
      L.union([{ x: 0, y: h.y - 30, width: 9999, height: 540 }]),
    );
    await L.clearAnnotations(win);

    // Code block
    await f.locator("pre").first().evaluate((p) => p.scrollIntoView({ block: "center" }));
    await f.locator("pre").first().hover(); // the language picker and copy button show on hover
    await win.waitForTimeout(700);
    const code = await L.box(f, "pre", 0);
    await L.annotate(win, [
      {
        rect: code,
        text: "Code blocks with a language picker and a copy button",
      },
    ]);
    await L.shot(win, "code-block", L.union([code], 40));
    await L.clearAnnotations(win);

    // Image
    await scrollTo(f, NOIMG, 0);
    await f.locator(NOIMG).first().click();
    await win.waitForTimeout(700);
    const img = await L.box(f, NOIMG, 0);
    await L.annotate(win, [
      {
        rect: img,
        text: "Click an image to resize it, replace it or ask AI about it",
      },
    ]);
    await L.shot(win, "image-selected", L.union([img], 40));
    await L.clearAnnotations(win);

    // Slash menu (click the last block: the page centre may be the selected image)
    await f.locator(".ProseMirror > p").last().click();
    await win.keyboard.press("Meta+End");
    await win.keyboard.press("Enter");
    await win.keyboard.type("/");
    await win.waitForTimeout(900);
    const slash = await L.box(f, ".slash-command-menu");
    await L.annotate(win, [
      {
        rect: slash,
        text: "Type / to insert headings, tables, alerts, diagrams and more",
      },
    ]);
    await L.shot(
      win,
      "slash-menu",
      L.union([
        slash,
        { x: 0, y: slash.y - 24, width: 9999, height: slash.height + 72 },
      ]),
    );
    await L.clearAnnotations(win);
    await win.keyboard.press("Escape");
    await win.keyboard.press("Backspace");

    // Wikilink picker
    await win.keyboard.type("See [[");
    await win.waitForTimeout(900);
    const wl = await L.box(
      f,
      "[role=listbox]:visible, [role=menu]:visible, .suggestions:visible",
    ).catch(() => null);
    if (wl) {
      await L.annotate(win, [
        {
          rect: wl,
          text: "Type [[ to link to any note in the workspace",
        },
      ]);
    }
    await L.shot(
      win,
      "wikilink-picker",
      wl
        ? L.union([
            wl,
            { x: 0, y: wl.y - 140, width: 9999, height: wl.height + 180 },
          ])
        : undefined,
    );
    await L.clearAnnotations(win);
  } finally {
    await s.app.close();
  }
};
