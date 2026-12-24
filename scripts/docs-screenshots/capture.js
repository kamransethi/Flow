// Captures the docs site media from the flow-feature-tour workspace.
//   npm run build:debug && node scripts/docs-screenshots/capture.js [shots|videos|all]
const fs = require("fs");
const path = require("path");
const L = require("./lib");

const args = process.argv.slice(2);
const arg = args[0] || "all";
const only = args.filter((a) => !["all", "shots", "videos"].includes(a));
const wantShots = arg === "all" || arg === "shots";
const wantVideos = arg === "all" || arg === "videos";
const selected = (name) =>
  only.length === 0 || only.some((part) => name.includes(part));

async function safe(name, fn) {
  if (!selected(name)) return;
  try {
    await fn();
  } catch (error) {
    console.error(`FAILED ${name}: ${String(error.message).split("\n")[0]}`);
    process.exitCode = 1;
  }
}

async function findGraphFrame(win) {
  return L.findFrame(win, (frame) =>
    frame.evaluate(
      () =>
        !!document.querySelector(
          'input[placeholder*="graph" i], input[placeholder*="Find node"]',
        ) && /2D/.test(document.body.textContent || ""),
    ),
  );
}

async function captureShots() {
  const s = await L.launch({ width: 1440, height: 900 });
  const { win } = s;
  try {
    await safe("welcome", async () => {
      const f = await L.editorFrame(win, "Welcome to Flow");
      await f
        .locator('img[alt="Flow tour map"]')
        .first()
        .waitFor({ state: "visible", timeout: 15000 });
      await win.waitForTimeout(1200);
      await s.shot("landing/hero.webp", { maxWidth: 2000, quality: 88 });
      await s.shot("shots/welcome.webp");
    });

    await safe("writing blocks", async () => {
      await L.closeActiveTab(win);
      const f = await L.openFile(win, "01_writing/02_markdown_and_blocks.md", {
        marker: "Quotes and GitHub alerts",
      });
      await L.scrollTo(f, 'h2:has-text("Quotes and GitHub alerts")');
      await s.shot("shots/writing-blocks.webp");
      await L.scrollTo(f, 'table:has-text("Order placed")');
      await s.shot("shots/writing-tables.webp");
    });

    await safe("links and backlinks", async () => {
      await L.closeActiveTab(win);
      const f = await L.openFile(
        win,
        "01_writing/03_links_and_backlinks.markdown",
        { marker: "Embedded images" },
      );
      await f
        .locator('img[alt="Flow tour map"], img[alt="Flow note cycle"]')
        .first()
        .waitFor({ state: "visible", timeout: 15000 })
        .catch(() => {});
      await win.waitForTimeout(1000);
      const linkTab = f.locator(
        '[role=tab][aria-label*="link" i], [role=tab][title*="link" i]',
      );
      if ((await linkTab.count()) > 0) {
        await linkTab.first().click().catch(() => {});
        await win.waitForTimeout(1500);
      }
      await s.shot("shots/writing-links.webp");
    });

    await safe("mermaid", async () => {
      await L.closeActiveTab(win);
      const f = await L.openFile(win, "02_diagrams/01_mermaid.md", {
        marker: "Publishing sequence",
      });
      await f
        .locator(
          '.drawing-block-wrapper[data-format="mermaid"] .mermaid-render-block svg',
        )
        .first()
        .waitFor({ state: "visible", timeout: 30000 });
      await L.scrollTo(
        f,
        '.drawing-block-wrapper[data-format="mermaid"]',
        { block: "center" },
      );
      await win.waitForTimeout(800);
      await s.shot("shots/diagrams-mermaid.webp");
    });

    await safe("bpmn", async () => {
      await L.closeActiveTab(win);
      await L.openFile(
        win,
        "02_diagrams/media/05_bpmn_order_fulfilment.bpmn",
      );
      const frame = await L.findFrame(win, (f) =>
        f.evaluate(() => !!document.querySelector(".bpmn-panel-root")),
      );
      await frame
        .locator("#bpmn-canvas svg")
        .first()
        .waitFor({ state: "visible", timeout: 30000 });
      await win.waitForTimeout(2500);
      await s.shot("shots/diagrams-bpmn.webp");
    });

    await safe("excalidraw", async () => {
      await L.closeActiveTab(win);
      const f = await L.openFile(win, "02_diagrams/05_excalidraw.md", {
        marker: "Release 2.4 planning board",
      });
      await f
        .locator(
          '.drawing-block-wrapper[data-format="drawing"] .drawing-block-svg-preview svg',
        )
        .first()
        .waitFor({ state: "visible", timeout: 30000 });
      await L.scrollTo(f, '.drawing-block-wrapper[data-format="drawing"]');
      await win.waitForTimeout(800);
      await s.shot("shots/diagrams-excalidraw.webp");
    });

    await safe("inline spreadsheet", async () => {
      await L.closeActiveTab(win);
      const f = await L.openFile(win, "03_office/04_spreadsheets.md", {
        marker: "Inline spreadsheet block",
      });
      await f
        .locator('.ui-embed-card[data-embed-type="spreadsheet"]')
        .first()
        .waitFor({ state: "visible", timeout: 25000 });
      await L.scrollTo(f, '.ui-embed-card[data-embed-type="spreadsheet"]');
      await win.waitForTimeout(1000);
      await s.shot("shots/inline-spreadsheet.webp");
    });

    await safe("forms", async () => {
      await L.closeActiveTab(win);
      const f = await L.openFile(win, "04_forms/01_forms.md", {
        marker: "Incident intake form",
      });
      await f
        .locator(
          '.drawing-block-wrapper[data-format="form"] .ui-embed-card[data-embed-type="form"] [data-form-live] .fjs-form',
        )
        .first()
        .waitFor({ state: "visible", timeout: 30000 });
      await L.scrollTo(
        f,
        '.drawing-block-wrapper[data-format="form"] .ui-embed-card[data-embed-type="form"]',
      );
      await win.waitForTimeout(800);
      await s.shot("shots/forms.webp");
      await s.shot("landing/forms.webp");
    });

    await safe("html outline", async () => {
      await L.closeActiveTab(win);
      await L.openFile(
        win,
        "05_outlines/media/01_quarterly_business_review.html",
      );
      const outline = await L.findFrame(win, (frame) =>
        frame.evaluate(
          () => document.querySelectorAll(".ho-group").length > 0,
        ),
      );
      await win.waitForTimeout(3000);
      const show = outline.getByRole("button", { name: "Show outline" });
      if (await show.isVisible({ timeout: 1000 }).catch(() => false)) {
        await show.click().catch(() => {});
      }
      await win.waitForTimeout(1500);
      await s.shot("shots/html-outline.webp");
      await s.shot("landing/outline.webp");
    });

    await safe("office word", async () => {
      await L.closeActiveTab(win);
      await L.openFile(win, "03_office/media/01_projects_information_standard.docx");
      const frame = await L.findFrame(win, (f) =>
        f.evaluate(
          () =>
            !!document.querySelector(".office-viewer-host canvas") &&
            !!document.body.textContent?.includes(
              "01_projects_information_standard.docx",
            ),
        ),
      );
      await frame
        .locator(".office-page-count")
        .waitFor({ state: "visible", timeout: 20000 });
      await win.waitForTimeout(2000);
      await frame
        .getByRole("button", { name: "Next page" })
        .click()
        .catch(() => {});
      await win.waitForTimeout(2000);
      await s.shot("shots/office-word.webp");
    });

    await safe("office presentation", async () => {
      await L.closeActiveTab(win);
      await L.openFile(win, "03_office/media/02_mapping_your_stack.pptx");
      const frame = await L.findFrame(win, (f) =>
        f.evaluate(
          () =>
            !!document.querySelector(".office-viewer-host canvas") &&
            !!document.body.textContent?.includes("02_mapping_your_stack.pptx"),
        ),
      );
      await frame
        .locator(".office-page-count")
        .waitFor({ state: "visible", timeout: 25000 });
      await frame.locator(".office-page-input").fill("12");
      await frame.locator(".office-page-input").press("Enter");
      await win.waitForTimeout(2000);
      await frame
        .getByRole("button", { name: /Present/i })
        .first()
        .click()
        .catch(() => {});
      await win.waitForTimeout(2500);
      await s.shot("shots/office-presentation.webp");
    });

    await safe("office pdf", async () => {
      await L.closeActiveTab(win);
      await L.openFile(win, "03_office/media/03_yosemite_brochure.pdf");
      const frame = await L.findFrame(win, (f) =>
        f.evaluate(
          () =>
            !!document.querySelector(".pdfViewer .page canvas") &&
            !!document.body.textContent?.includes("03_yosemite_brochure.pdf"),
        ),
      );
      await frame
        .locator(".pdf-page-count")
        .waitFor({ state: "visible", timeout: 25000 });
      await win.waitForTimeout(2500);
      await s.shot("shots/office-pdf.webp");
    });

    await safe("office spreadsheet", async () => {
      await L.closeActiveTab(win);
      await L.openFile(
        win,
        "03_office/media/04_grow_evaluation_framework.xlsx",
      );
      const frame = await L.findFrame(win, (f) =>
        f.evaluate(
          () =>
            !!document.querySelector("#ironcalc-root") &&
            !!document.body.textContent?.includes(
              "04_grow_evaluation_framework.xlsx",
            ),
        ),
      );
      await frame.locator("#ironcalc-root").waitFor({ state: "visible", timeout: 30000 });
      await win.waitForTimeout(4000);
      await s.shot("shots/office-spreadsheet.webp");
    });

  } finally {
    await s.close();
  }

  await safe("agent review", async () => {
    const r = await L.launch({ width: 1440, height: 900 });
    try {
      await L.closeActiveTab(r.win);
      const f = await L.openFile(r.win, "01_writing/01_welcome_to_flow.md", {
        marker: "Welcome to Flow",
      });
      await f
        .getByRole("button", { name: /Document properties/i })
        .first()
        .click({ timeout: 5000 })
        .catch(() => {});
      await r.win.waitForTimeout(1200);
      const file = path.join(r.dir, "01_writing/01_welcome_to_flow.md");
      let text = fs.readFileSync(file, "utf8");
      text = text.replace(
        "Every note stays plain, portable Markdown, while tables, diagrams, forms and documents render in place around it.",
        "Every note stays plain, portable Markdown, while tables, diagrams, forms and documents render in place around it. Changes from your agent arrive as reviewable blocks.",
      );
      text = text.replace(
        "Ready to write? Continue to",
        "## A note from your agent\n\nThis section was added by an external tool while the note was open. Accept it, open the diff or revert it.\n\nReady to write? Continue to",
      );
      fs.writeFileSync(file, text, "utf8");
      await f
        .getByTestId("agent-review-bar")
        .waitFor({ state: "visible", timeout: 15000 });
      const changed = f
        .locator("p.agent-review-changed")
        .filter({ hasText: "Changes from your agent" })
        .first();
      await changed.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await r.win.waitForTimeout(1500);
      await r.shot("landing/agent-review.webp");
      await r.shot("shots/agent-review.webp");
    } finally {
      await r.close();
    }
  });

  await safe("graph", async () => {
    const g = await L.launch({ width: 1440, height: 900 });
    try {
      await L.closeActiveTab(g.win);
      await L.runCommand(g.win, "Open knowledge graph");
      const frame = await findGraphFrame(g.win);
      await g.win.waitForTimeout(4000);
      await g.shot("shots/graph-2d.webp");
      await g.shot("landing/graph.webp", { maxWidth: 1600 });
      await frame
        .getByRole("button", { name: /^3D$/ })
        .first()
        .click({ timeout: 4000 })
        .catch(async () => {
          await frame.getByText("3D", { exact: true }).first().click();
        });
      await g.win.waitForTimeout(4500);
      await g.shot("shots/graph-3d.webp");
      await g.shot("landing/graph-3d.webp", { maxWidth: 1600 });
    } finally {
      await g.close();
    }
  });

  await safe("settings ai", async () => {
    const st = await L.launch({ width: 1440, height: 900 });
    try {
      await L.closeActiveTab(st.win);
      await L.runCommand(st.win, "Open settings");
      const frame = await L.findFrame(st.win, (f) =>
        f.evaluate(
          () =>
            !!document.querySelector('input[placeholder="Search all settings"]'),
        ),
      );
      await frame
        .getByText(/AI \(Beta\)/)
        .first()
        .click({ timeout: 4000 })
        .catch(() => {});
      await st.win.waitForTimeout(2500);
      await st.shot("shots/settings-ai.webp");
    } finally {
      await st.close();
    }
  });
}

async function captureVideos() {
  const videoRoot = path.join(L.ROOT, "tmp/docs-videos");
  fs.rmSync(videoRoot, { recursive: true, force: true });
  fs.mkdirSync(videoRoot, { recursive: true });

  // 1. Writing: type text, open the slash menu, edit a table cell.
  await safe("video writing", async () => {
    const s = await L.launch({
      openFile: "01_writing/02_markdown_and_blocks.md",
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
    });
    const { win } = s;
    const raw = path.join(videoRoot, "writing.mp4");
    try {
      await L.prepareVideoWindow(s);
      const f = await L.editorFrame(win, "Chemistry and math-style text");
      const paragraph = f
        .locator("p")
        .filter({ hasText: "Chemistry and math-style text" })
        .first();
      await paragraph.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await win.waitForTimeout(1200);
      const rec = L.startGdigrab(s, raw);
      await win.waitForTimeout(1000);
      const mark = (Date.now() - rec.startedAt) / 1000;
      const box = await paragraph.boundingBox();
      await win.mouse.click(box.x + box.width - 8, box.y + box.height - 10);
      await win.waitForTimeout(350);
      await win.keyboard.type(" Every change stays readable in Git.", { delay: 50 });
      await win.keyboard.press("Enter");
      await win.waitForTimeout(300);
      await win.keyboard.type("/", { delay: 60 });
      await win.waitForTimeout(1500);
      await win.keyboard.press("Escape");
      await win.waitForTimeout(400);
      await win.keyboard.press("Backspace");
      await win.waitForTimeout(300);
      await L.scrollTo(f, 'table:has-text("Order placed")');
      const cell = f.locator('table:has-text("Order placed") td').nth(1);
      await cell.click();
      await win.keyboard.press("End");
      await win.keyboard.type(" team", { delay: 60 });
      await win.waitForTimeout(500);
      await win.keyboard.press(`${L.MOD}+s`);
      await win.waitForTimeout(900);
      const stop = (Date.now() - rec.startedAt) / 1000;
      await rec.stop();
      L.finalizeVideo({
        raw,
        outPath: path.join(L.LANDING, "writing.mp4"),
        posterPath: path.join(L.LANDING, "writing-poster.webp"),
        startSec: mark,
        durationSec: Math.min(stop - mark, 11),
        topPx: s.top,
      });
    } finally {
      await s.close();
    }
  });

  // 2. Diagrams: Mermaid preview and the full-size diagram viewer.
  await safe("video diagrams", async () => {
    const s = await L.launch({
      openFile: "02_diagrams/01_mermaid.md",
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
    });
    const { win } = s;
    const raw = path.join(videoRoot, "diagrams.mp4");
    try {
      await L.prepareVideoWindow(s);
      const f = await L.editorFrame(win, "Publishing sequence");
      await f
        .locator(
          '.drawing-block-wrapper[data-format="mermaid"] .mermaid-render-block svg',
        )
        .first()
        .waitFor({ state: "visible", timeout: 30000 });
      await L.scrollTo(
        f,
        '.drawing-block-wrapper[data-format="mermaid"]',
        { block: "center" },
      );
      await win.waitForTimeout(800);
      const rec = L.startGdigrab(s, raw);
      await win.waitForTimeout(1000);
      const mark = (Date.now() - rec.startedAt) / 1000;
      const wrapper = f
        .locator('.drawing-block-wrapper[data-format="mermaid"]')
        .first();
      await wrapper.hover();
      await win.waitForTimeout(1400);
      await wrapper.locator(".ui-embed-card-body svg").first().dblclick();
      await win.waitForTimeout(2600);
      const viewer = await L.findFrame(win, (frame) =>
        frame.evaluate(() => !!document.querySelector(".diagram-viewer-viewport")),
      );
      await viewer
        .locator('button[aria-label="Zoom in"]')
        .first()
        .click({ timeout: 4000 })
        .catch(() => {});
      await win.waitForTimeout(700);
      await viewer
        .locator('button[aria-label="Zoom in"]')
        .first()
        .click({ timeout: 4000 })
        .catch(() => {});
      await win.waitForTimeout(1300);
      await viewer
        .locator('button[aria-label="Fit to window"]')
        .first()
        .click({ timeout: 4000 })
        .catch(() => {});
      await win.waitForTimeout(1300);
      const stop = (Date.now() - rec.startedAt) / 1000;
      await rec.stop();
      L.finalizeVideo({
        raw,
        outPath: path.join(L.LANDING, "diagrams.mp4"),
        posterPath: path.join(L.LANDING, "diagrams-poster.webp"),
        startSec: mark,
        durationSec: Math.min(stop - mark, 10),
        topPx: s.top,
      });
    } finally {
      await s.close();
    }
  });

  // 3. Office: Word, PowerPoint, PDF and spreadsheet tabs.
  await safe("video office", async () => {
    const s = await L.launch({
      openFile: "01_writing/01_welcome_to_flow.md",
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
    });
    const { win } = s;
    const raw = path.join(videoRoot, "office.mp4");
    try {
      await L.prepareVideoWindow(s);
      await L.closeActiveTab(win);
      await L.openFile(win, "03_office/media/01_projects_information_standard.docx");
      await L.findFrame(win, (f) =>
        f.evaluate(
          () =>
            !!document.querySelector(".office-viewer-host canvas") &&
            !!document.body.textContent?.includes(
              "01_projects_information_standard.docx",
            ),
        ),
      );
      await L.openFile(win, "03_office/media/02_mapping_your_stack.pptx");
      await L.findFrame(win, (f) =>
        f.evaluate(
          () =>
            !!document.querySelector(".office-viewer-host canvas") &&
            !!document.body.textContent?.includes("02_mapping_your_stack.pptx"),
        ),
      );
      await L.openFile(win, "03_office/media/03_yosemite_brochure.pdf");
      await L.findFrame(win, (f) =>
        f.evaluate(
          () =>
            !!document.querySelector(".pdfViewer .page canvas") &&
            !!document.body.textContent?.includes("03_yosemite_brochure.pdf"),
        ),
      );
      await L.openFile(win, "03_office/media/04_grow_evaluation_framework.xlsx");
      const sheet = await L.findFrame(win, (f) =>
        f.evaluate(
          () =>
            !!document.querySelector("#ironcalc-root") &&
            !!document.body.textContent?.includes(
              "04_grow_evaluation_framework.xlsx",
            ),
        ),
      );
      await sheet.locator("#ironcalc-root").waitFor({ state: "visible", timeout: 30000 });
      await win.waitForTimeout(3500);
      const tabs = win.locator(".tabs-container .tab");
      const clickFile = async (name) =>
        tabs.filter({ hasText: name }).first().click();
      await clickFile("01_projects_information_standard.docx");
      await win.waitForTimeout(1500);
      const rec = L.startGdigrab(s, raw);
      await win.waitForTimeout(1000);
      const mark = (Date.now() - rec.startedAt) / 1000;
      await win.waitForTimeout(600);
      await clickFile("02_mapping_your_stack.pptx");
      await win.waitForTimeout(2200);
      await clickFile("03_yosemite_brochure.pdf");
      await win.waitForTimeout(2200);
      await clickFile("04_grow_evaluation_framework.xlsx");
      await win.waitForTimeout(2500);
      const stop = (Date.now() - rec.startedAt) / 1000;
      await rec.stop();
      L.finalizeVideo({
        raw,
        outPath: path.join(L.LANDING, "office.mp4"),
        posterPath: path.join(L.LANDING, "office-poster.webp"),
        startSec: mark,
        durationSec: Math.min(stop - mark, 9),
        topPx: s.top,
      });
    } finally {
      await s.close();
    }
  });
}

(async () => {
  if (wantShots) await captureShots();
  if (wantVideos) await captureVideos();
})();
