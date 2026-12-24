// Command-driven panels: graph, settings, skills library, Ask AI.

exports.run = async (L) => {
  const { fbox, groupAt, region } = L;
  const s = await L.launch("note-management.md", {}, {});
  const { win } = s;
  try {
    const f = await L.editorFrame(win);

    await L.safe("ask-ai-menu", async () => {
      await L.resize(s, 1240); // the Ask AI button folds into the overflow menu when narrower
      await f
        .locator("p", { hasText: "Cut the time" })
        .first()
        .click({ clickCount: 3 });
      await win.waitForTimeout(600);
      const btn = await L.box(f, '[class~="toolbar-item-askAi"]');
      await f.locator('[class~="toolbar-item-askAi"]').click();
      await win.waitForTimeout(900);
      const menu = await fbox(win, "[role=menu]:visible, .ui-popover:visible");
      const sum = await fbox(win, "text=Summarize").catch(() => null);
      const items = [
        { rect: btn, text: "Ask AI works on the selected text", side: "left" },
        {
          rect: menu,
          text: "Rephrase, shorten or change the tone; the result replaces the text after you review it",
          side: "left",
        },
      ];
      if (sum)
        items.push({
          rect: sum,
          text: "Summarize or clarify the passage",
          side: "left",
        });
      await L.annotate(win, items);
      await L.shot(win, "ask-ai-menu", L.union([btn, menu], 120));
      await win.keyboard.press("Escape");
      await L.resize(s, 1130);
    });

    const fresh = async (cmd) => {
      await win.keyboard.press("Meta+k");
      await win.keyboard.press("Meta+w");
      await win.waitForTimeout(800);
      await L.runCommand(win, cmd);
      await win.waitForTimeout(2500);
    };

    await L.safe("graph", async () => {
      await fresh("Open knowledge graph");
      const SC = 'input[placeholder="Find node"]';
      const find = await fbox(win, SC);
      const d2 = await fbox(win, "text=2D", SC);
      const locked = await fbox(win, "text=Group locked", SC);
      const legend = await fbox(win, "text=Notes", SC);
      await L.annotate(win, [
        { rect: find, text: "Find a note or tag by name", side: "left" },
        { rect: locked, text: "Group by folder or tag", side: "right" },
        { rect: d2, text: "Switch between 2D and 3D", side: "left" },
        { rect: legend, text: "Legend: notes and tags", side: "right" },
      ]);
      await L.shot(win, "graph-panel", await groupAt(win, find));
    });

    await L.safe("settings", async () => {
      await fresh("Open settings");
      // Settings opens beside the editor; one column gives it the window's width.
      await L.runCommand(win, "View: Single Column Editor Layout");
      await win.waitForTimeout(1500);
      const SC = 'input[placeholder="Search all settings"]';
      const search = await fbox(win, SC);
      const nav = await fbox(win, "text=Integrations", SC);
      const mcp = await fbox(win, "text=Quick prompts", SC);
      const theme = await fbox(win, "text=Zoom level", SC);
      await L.annotate(win, [
        { rect: search, text: "Search every Flow setting", side: "right" },
        {
          rect: nav,
          text: "Sections: Editor, AI, Media, Export, Import, Index, Doctor",
          side: "left",
        },
        {
          rect: mcp,
          text: "Quick prompts: your own Ask AI actions",
          side: "left",
        },
        { rect: theme, text: "Appearance and editor options", side: "right" },
      ]);
      await L.shot(win, "settings-panel", await groupAt(win, search));
    });

    await L.safe("settings-ai", async () => {
      const SC = 'input[placeholder="Search all settings"]';
      for (const fr of win.frames()) {
        const ai = fr.locator('nav >> text="AI"').first();
        if (await ai.isVisible().catch(() => false)) {
          await ai.click();
          break;
        }
      }
      await win.waitForTimeout(4000); // the endpoint check talks to the mock model
      // The control that follows a setting's label.
      const row = (label) =>
        fbox(win, `text="${label}" >> xpath=following::*[self::select or self::input][1]`, SC);
      const conn = await row("AI connection");
      const ep = await row("URL of an Ollama-compatible server.");
      const model = await row("Text model for Refine, Explain and table naming.");
      await L.annotate(win, [
        { rect: conn, text: "Where AI actions send requests; Disabled hides them all", side: "right" },
        { rect: ep, text: "The server URL, checked as you type", side: "right" },
        { rect: model, text: "Text model; Refresh lists what the server has", side: "right" },
      ]);
      await L.shot(win, "settings-ai", L.union([await fbox(win, `text="AI connection"`, SC), model, await fbox(win, `button:has-text("Refresh")`, SC)], 24));
    });

    await L.safe("skills", async () => {
      await L.resize(s, 1180); // the category rail hides below a 760px panel
      await fresh("Browse skills library");
      await L.runCommand(win, "View: Single Column Editor Layout");
      await win.waitForTimeout(8000); // catalogues load over the network
      const SC = "text=Open Best Skills";
      const cards = [];
      for (const fr of win.frames()) {
        const c = fr.locator(".skills-card");
        if (await c.first().isVisible().catch(() => false)) {
          const b = await c.nth(2).boundingBox();
          if (b) cards.push(b);
          break;
        }
      }
      if (!cards.length) throw new Error("no skill card");
      await L.annotate(win, [
        { rect: L.union([await fbox(win, 'label:has-text("Source")', SC), await fbox(win, 'button:has-text("Add source")', SC)], 2), text: "Filter by source, or add a GitHub repository", side: "left" },
        { rect: await fbox(win, ".skills-rail", SC), text: "Categories, with production-ready skills first", side: "left" },
        { rect: await fbox(win, 'button:has-text("Open Best Skills")', SC), text: "Open the Best Skills rankings on GitHub", side: "right" },
        { rect: cards[0], text: "Each card shows source, risk, version and certification", side: "right" },
      ]);
      const hub = await fbox(win, 'button:has-text("Open Best Skills")', SC);
      await L.shot(win, "skills-library", await groupAt(win, hub));
      await L.resize(s, 1130);
    });

    await L.safe("skills-add-source", async () => {
      await L.runCommand(win, "Flow: Add skill source");
      await win.waitForTimeout(4000);
      const D = "text=Add skill source";
      const dlg = await fbox(win, 'dialog[open], [role="dialog"]', D);
      await L.annotate(win, [
        { rect: await fbox(win, 'input[placeholder^="owner/repo"]', D), text: "A GitHub repository, or paste its URL", side: "left" },
        { rect: await fbox(win, 'input[placeholder="skills"]', D), text: "The folder that holds one folder per skill", side: "left" },
        { rect: await fbox(win, 'input[placeholder="github.com"]', D), text: "Change the host for GitHub Enterprise", side: "right" },
        { rect: await fbox(win, "text=Save for >> xpath=..", D), text: "Save for this workspace or just you", side: "right" },
      ]);
      await L.shot(win, "skills-add-source", L.union([dlg], 24));
      await win.keyboard.press("Escape");
    });
  } finally {
    await s.app.close();
  }
};
