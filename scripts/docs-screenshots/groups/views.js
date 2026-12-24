// Toolbar, toolbar menus, properties panel, frontmatter, outline.
const item = (cls) => `[class~="toolbar-item-${cls}"]`;

exports.run = async (L) => {
  const s = await L.launch("note-management.md", {}, { w: 1280, h: 860 });
  const { win } = s;
  try {
    const f = await L.editorFrame(win);
    await win.waitForTimeout(1500);
    const labels = await f.evaluate(() =>
      [...document.querySelectorAll(".toolbar-control")].map(
        (e) =>
          (e.getAttribute("aria-label") || e.textContent || "").trim() +
          " :: " +
          [...e.classList].find((c) => c.startsWith("toolbar-item-")),
      ),
    );
    console.log("TOOLBAR", JSON.stringify(labels));

    await L.safe("toolbar", async () => {
      const bar = await L.box(f, ".formatting-toolbar");
      const pick = async (cls, text) => ({
        rect: await L.box(f, item(cls)),
        text,
        side: "top",
        pad: 1, // neighbouring buttons: keep the rings apart
      });
      const items = [];
      for (const [cls, text] of [
        ["save", "Save the file"],
        ["export.git", "Save to Git"],
        ["history.undo", "Undo and redo"],
        ["insert", "Insert tables, diagrams, panels"],
        ["askAi", "Ask AI about the page"],
        ["view.toggleProperties", "Document properties"],
        ["format.bold", "Bold, italic, underline"],
        ["format.highlight", "Highlight"],
        ["colour", "Text colour"],
        ["list.bullet", "Lists and tasks"],
      ]) {
        try {
          items.push(await pick(cls, text));
        } catch {
          console.log("missing toolbar item", cls);
        }
      }
      await L.annotate(win, items);
      await L.shot(win, "toolbar", L.union([bar], 2));
    });

    const menuShot = async (name, cls, sel, text) => {
      await L.safe(name, async () => {
        const btn = await L.box(f, item(cls));
        await f.locator(item(cls)).click();
        await win.waitForTimeout(700);
        const menu = await L.box(f, sel);
        await L.annotate(win, [{ rect: menu, text, side: "right" }]);
        await L.shot(win, name, L.union([btn, menu], 28));
        await win.keyboard.press("Escape");
        await win.waitForTimeout(300);
      });
    };
    await menuShot(
      "toolbar-insert-menu",
      "insert",
      ".ui-block-menu",
      "The Insert menu adds tables, diagrams, panels, images and links",
    );
    await menuShot(
      "toolbar-more-menu",
      "overflow",
      "[role=menu]:visible",
      "More tools: export to Word or PDF, start a presentation",
    );
    await menuShot(
      "paragraph-menu",
      "paragraph",
      "[role=menu]:visible, [role=listbox]:visible",
      "Turn any block into a heading, quote, code block or callout",
    );

    await L.safe("properties", async () => {
      const tabs = f.locator("[role=tab]");
      const n = await tabs.count();
      const info = [
        ["properties-outline", "Outline: click a heading to jump to it"],
        [
          "properties-frontmatter",
          "Front matter fields and the file's git history",
        ],
        ["properties-links", "Links in and out of this page"],
        ["properties-graph", "Local graph: this note and its neighbours"],
        [
          "properties-issues",
          "Issues: broken links and the document check",
        ],
        ["properties-ai", "AI actions for this page"],
      ];
      for (let i = 0; i < Math.min(n, info.length); i++) {
        await tabs.nth(i).click();
        await win.waitForTimeout(2000);
        const panel = await L.box(f, ".ui-side-panel, [class*=side-panel]", 0);
        const tab = await tabs.nth(i).boundingBox();
        await L.annotate(win, [
          { rect: tab, text: info[i][1], side: "left", pad: 6 },
        ]);
        await L.shot(win, info[i][0], {
          ...panel,
          height: Math.min(panel.height, 460),
        });
      }
    });

    await L.safe("meta-bar", async () => {
      const bar = await L.box(f, "text=VIEW FRONTMATTER >> xpath=..");
      const h1 = await L.box(f, ".ProseMirror h1");
      await L.annotate(win, [
        {
          rect: bar,
          text: "Front matter summary: updated date, word count, reading time",
          side: "right",
        },
      ]);
      await L.shot(win, "frontmatter-meta-bar", L.union([bar, h1], 12));
    });
  } finally {
    await s.app.close();
  }
};
