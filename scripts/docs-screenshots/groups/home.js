// Flow Home sidebar (Note, Workspace, Skills, Setup) and the Flow
// Outline for HTML. Uses a small generated HTML demo page.
const fs = require("fs");
const path = require("path");


exports.run = async (L) => {
  const { fbox, region } = L;
  const s = await L.launch("note-management.md", {}, {});
  const { win } = s;
  try {
    const openHome = async () => {
      await win.locator('.activitybar [aria-label^="Flow"]').first().click();
      await win.waitForTimeout(3000);
    };
    const tab = async (name) => {
      for (const fr of win.frames()) {
        const l = fr.getByRole("tab", { name: new RegExp("^" + name) });
        if (await l.isVisible().catch(() => false)) {
          await l.click();
          break;
        }
      }
      await win.waitForTimeout(2000);
    };
    const side = async (sel, text) => fbox(win, sel, text);
    const sidebar = async (name) =>
      L.shot(win, name, { ...(await region(win, ".part.sidebar")), full: true });

    await openHome();
    // Widen the sidebar so the four tab labels show in full.
    const sb = await win.locator(".part.sidebar").boundingBox();
    if (sb) {
      const y = sb.y + sb.height / 2;
      await win.mouse.move(sb.x + sb.width + 1, y);
      await win.mouse.down();
      await win.mouse.move(sb.x + sb.width + 90, y, { steps: 8 });
      await win.mouse.up();
      await win.waitForTimeout(800);
    }
    await L.runCommand(win, "Flow: Refresh home");
    await win.waitForTimeout(6000);

    await L.safe("home-note", async () => {
      await tab("Note");
      await L.annotate(win, [
        { rect: await side("[role=tablist]", "text=Workspace"), text: "Four tabs: Note, Workspace, Skills and Setup", side: "right" },
        { rect: await side("text=Show in graph", "text=Workspace"), text: "The open note and its neighbours, as a small graph", side: "right" },
        { rect: await side("text=Linked from", "text=Workspace"), text: "Linked from, Links to and Related notes", side: "right" },
        { rect: await side("text=1 broken link", "text=Workspace"), text: "Broken links, with Fix and Repair all", side: "right" },
        { rect: await side("text=Summarise links", "text=Workspace"), text: "Ask agent suggestions, when AI is available", side: "right" },
      ]);
      await sidebar("flow-home-note");
    });

    await L.safe("home-workspace", async () => {
      await tab("Workspace");
      const W = "text=Needs attention";
      await L.annotate(win, [
        { rect: await side("text=Open full graph", W), text: "Note, link and orphan totals, with a button for the full graph", side: "right" },
        { rect: await side("text=1 broken link", W), text: "Broken links, ambiguous links and orphan notes, ranked", side: "right" },
        { rect: await side("text=Whole workspace", W), text: "Pick the scope to check, then re-scan", side: "right" },
        { rect: await side("button:has-text(\"Quick scan\")", W), text: "Rescan or rebuild the index", side: "right" },
      ]);
      await sidebar("flow-home-workspace");
    });

    await L.safe("home-skills", async () => {
      await tab("Skills");
      const K = "text=Browse skills library";
      await win.waitForTimeout(2000);
      for (const fr of win.frames()) {
        const r = fr.locator('button:has-text("Refresh")').first();
        if (await r.isVisible().catch(() => false)) {
          await r.click();
          break;
        }
      }
      await win.waitForTimeout(15000); // sources load over the network
      await L.annotate(win, [
        { rect: await side("text=Flow skills", K), text: "Add the Markdown and Presentation skills for your agent", side: "right" },
        { rect: await side("text=/^Installed/", K), text: "Installed skills, in this workspace and global", side: "right" },
        { rect: await side("button:has-text(\"Add source\")", K), text: "Add a GitHub repository of skills", side: "right" },
        { rect: await side("button:has-text(\"Refresh\")", K), text: "Refresh the skill sources", side: "right" },
        { rect: await side("button:has-text(\"Browse skills library\")", K), text: "Open the skills library", side: "right" },
      ]);
      await sidebar("flow-home-skills");
      await sidebar("flow-home-skills-clean");
    });

    await L.safe("home-setup", async () => {
      await tab("Setup");
      const S = "text=Show log";
      await L.annotate(win, [
        { rect: await side("text=Get started", S), text: "Get started checklist", side: "right" },
        { rect: L.union([await side("button:has-text(\"Update all\")", S), await side("button:has-text(\"Refresh\")", S)], 2), text: "Install or update all plugins, or refresh the list", side: "right" },
        { rect: await side("text=Connections", S), text: "Connections: Git", side: "right" },
        { rect: await side("button:has-text(\"Show log\")", S), text: "Show the Flow log", side: "right" },
      ]);
      await sidebar("flow-home-setup");
    });

    // Flow Outline for HTML: .html opens in Flow Outline by default.
    const outlineFrame = async () => {
      for (let t = 0; t < 30; t++) {
        for (const fr of win.frames()) {
          if (await fr.locator(".ho-body").first().isVisible().catch(() => false)) return fr;
        }
        await win.waitForTimeout(400);
      }
      throw new Error("no outline frame");
    };
    const previewFrame = async () => {
      for (let t = 0; t < 30; t++) {
        for (const fr of win.frames()) {
          if (await fr.locator(".slide.active [data-flow-outline-seg]").first().isVisible().catch(() => false)) return fr;
        }
        await win.waitForTimeout(400);
      }
      throw new Error("no preview frame");
    };
    let ho;
    await L.safe("html-outline", async () => {
      fs.writeFileSync(
        path.join(s.dir, "demo.html"),
        "<!doctype html><html><head><title>Demo</title></head><body>\n<h1>1 · Flow</h1><h2>Document</h2><p>Write intent in Markdown.</p><p>Review every change.</p></body></html>\n",
      );
      await win.keyboard.press("Meta+b");
      await win.waitForTimeout(800);
      await L.resize(s, 1140); // narrow, so the shot stays readable; narrower and the outline toolbar overlaps
      await win.keyboard.press("Meta+p");
      await win.waitForTimeout(500);
      await win.keyboard.type("demo.html");
      await win.waitForTimeout(800);
      await win.keyboard.press("Enter");
      await win.waitForTimeout(5000);
      ho = await outlineFrame();
      await ho.getByRole("button", { name: "Show outline" }).click();
      await win.waitForTimeout(1200);
      // Slide groups open collapsed; expand the first two so fields show.
      for (const label of ["1 · Flow", "Document"]) {
        const h = ho.getByText(label, { exact: true }).first();
        if (await h.isVisible().catch(() => false)) await h.click();
        await win.waitForTimeout(500);
      }
      const g = await win.locator(".editor-group-container").first().boundingBox();
      const F = 'input[placeholder="Filter text"]';
      await L.annotate(win, [
        { rect: await fbox(win, "text=Slide 1 of", F), text: "Step through the slides", side: "top" },
        { rect: await fbox(win, "iframe", F), text: "A live preview of the page, on the left", side: "left" },
        { rect: await fbox(win, "text=Page title >> xpath=..", F), text: "Every text field, grouped by slide, on the right", side: "right" },
      ]);
      await L.shot(win, "html-outline", g);
      await L.shot(win, "html-outline-clean", g);
    });

    await L.safe("html-outline-toggles", async () => {
      const F = 'input[placeholder="Filter text"]';
      const t = async (label) => fbox(win, `[aria-label="${label}"]`, F);
      const edit = await t("Edit text on the slide");
      const hint = await t("Show editable text");
      const outl = await t("Hide outline");
      const full = await t("Full screen");
      const strip = L.union([await fbox(win, 'button:has-text("Open as text")', F), edit, full], 10);
      strip.width += 80;
      await L.annotate(win, [
        { rect: edit, text: "Type on the slide", side: "top", w: 120 },
        { rect: hint, text: "Show editable text on hover", side: "bottom", w: 120 },
        { rect: outl, text: "Show or hide the outline", side: "top", w: 120 },
        { rect: full, text: "Full screen preview", side: "bottom", w: 120 },
      ]);
      await L.shot(win, "html-outline-toggles", strip);
    });

    await L.safe("html-outline-type", async () => {
      const pv = await previewFrame();
      const run = pv.locator(".slide.active .v").first();
      await run.click();
      await win.keyboard.press("End");
      await win.keyboard.type(" Every time.");
      await win.waitForTimeout(1500);
      const g = await win.locator(".editor-group-container").first().boundingBox();
      const edit = await pv.locator("[data-flow-outline-editing]").first().boundingBox();
      const field = await ho.locator(".ho-field[data-current] textarea").first().boundingBox();
      if (!edit || !field) throw new Error("no editing box or current field");
      await L.annotate(win, [
        { rect: edit, text: "A blue box marks the text you are editing", side: "left" },
        { rect: field, text: "The matching field follows as you type", side: "right" },
      ]);
      await L.shot(win, "html-outline-type", g);
      await L.shot(win, "html-outline-type-clean", g);
    });
  } finally {
    await s.app.close();
  }
};
