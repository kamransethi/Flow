import { test, expect, type Frame, type Page } from "@playwright/test";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  launchVSCode,
  pollFrame,
  waitForEditor,
  type VSCodeSession,
  MOD,
} from "./helpers/launch";
import { resolveFeatureTourRoot } from "../helpers/featureTourRepo";

/**
 * The feature-tour workspace through the real extension host: open each
 * chapter sample from the Explorer, assert its Flow surface, exercise its
 * main control, and keep notes clean (ADR 0005/0024).
 */

const SAMPLES = resolveFeatureTourRoot();
const CANVAS_BUNDLE = path.resolve(
  __dirname,
  "../../../dist/ofk-canvas/index.html",
);
const HAS_CANVAS_BUNDLE = fs.existsSync(CANVAS_BUNDLE);
const REQUIRE_CANVAS = process.env.FLOW_REQUIRE_OFK_CANVAS === "1";

const GUIDE_DOCS = [
  "01_writing/01_welcome_to_flow.md",
  "01_writing/02_markdown_and_blocks.md",
  "01_writing/03_links_and_backlinks.markdown",
  "02_diagrams/01_mermaid.md",
  "02_diagrams/02_openflowkit.md",
  "02_diagrams/03_bpmn.md",
  "02_diagrams/04_dmn.md",
  "02_diagrams/05_excalidraw.md",
  "02_diagrams/06_d2.md",
  "02_diagrams/07_graphviz.md",
  "02_diagrams/08_drawio.md",
  "03_office/01_word_documents.md",
  "03_office/02_presentations.md",
  "03_office/03_pdf_brochures.md",
  "03_office/04_spreadsheets.md",
  "04_forms/01_forms.md",
  "05_outlines/01_html_outlines.md",
];

interface TourSession {
  session: VSCodeSession;
  workspaceDir: string;
  close: () => Promise<void>;
}

async function launchTour(): Promise<TourSession> {
  const workspaceDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "flow-feature-tour-"),
  );
  // Skip the sibling repo's .git: a copied index points at stale absolute
  // paths and makes VS Code's source control and file search churn.
  fs.cpSync(SAMPLES, workspaceDir, {
    recursive: true,
    filter: (src) => !src.split(path.sep).includes(".git"),
  });
  const session = await launchVSCode(
    "README.md",
    { "flow.aiConnection": "disabled" },
    { workspaceDir },
  );
  return {
    session,
    workspaceDir,
    close: async () => {
      await session.teardown("feature-tour");
      fs.rmSync(workspaceDir, {
        recursive: true,
        force: true,
        maxRetries: 20,
        retryDelay: 250,
      });
    },
  };
}

async function probeFrame(
  frame: Frame,
  probe: (frame: Frame) => Promise<boolean>,
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // A disposing webview frame can keep evaluate() pending forever; do not
    // let one stale frame block the lookup.
    return await Promise.race([
      probe(frame),
      new Promise<boolean>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("frame probe timed out")),
          2500,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function findFrame(
  window: Page,
  probe: (frame: Frame) => Promise<boolean>,
  timeoutMs = 25_000,
): Promise<Frame> {
  return pollFrame(window, (frame) => probeFrame(frame, probe), {
    timeout: timeoutMs,
    message: `No matching webview frame within ${timeoutMs}ms`,
  });
}

async function openSample(window: Page, relPath: string): Promise<void> {
  const file = relPath.split("/").pop()!;
  await window.keyboard.press(`${MOD}+p`);
  const input = window.locator(".quick-input-widget input").first();
  await expect(input).toBeVisible({ timeout: 5_000 });
  await input.fill(relPath);
  // Wait for the file search to list the target before pressing Enter: a
  // fixed delay races the indexer on a busy machine and Enter opens nothing.
  await expect(
    window
      .locator(".quick-input-list .monaco-list-row", { hasText: file })
      .first(),
  ).toBeVisible({ timeout: 15_000 });
  await window.keyboard.press("Enter");
  await expect(
    window.locator(".tabs-container .tab.active", { hasText: file }).first(),
  ).toBeVisible({ timeout: 15_000 });
}

async function closeActiveTab(window: Page): Promise<void> {
  const tabs = window.locator(".tabs-container .tab");
  const before = await tabs.count();
  const activeTab = window.locator(".tabs-container .tab.active").first();
  const close = activeTab
    .locator(".tab-actions .codicon-close, .codicon-close")
    .first();
  if ((await close.count()) > 0) {
    await activeTab.hover({ timeout: 5000 }).catch(() => {});
    await close.click({ timeout: 5000 }).catch(async () => {
      await close.click({ force: true, timeout: 5000 });
    });
  } else {
    await window.keyboard.press(`${MOD}+w`, { delay: 20 });
  }
  const dialog = window.locator(".monaco-dialog-box").first();
  await expect
    .poll(
      async () =>
        (await dialog.isVisible().catch(() => false)) ||
        (await tabs.count()) < before,
      { timeout: 5_000 },
    )
    .toBe(true);
  if (await dialog.isVisible().catch(() => false)) {
    const dontSave = dialog
      .getByRole("button", { name: /Don't Save|Don’t Save/i })
      .first();
    if (await dontSave.isVisible().catch(() => false)) {
      await dontSave.click().catch(() => {});
    } else {
      await window.keyboard.press("Escape").catch(() => {});
    }
    await expect
      .poll(
        async () =>
          !(await dialog.isVisible().catch(() => false)) ||
          (await tabs.count()) < before,
        { timeout: 5_000 },
      )
      .toBe(true);
  }
}

async function closeOnboarding(window: Page): Promise<void> {
  for (let i = 0; i < 6; i++) {
    let dismissed = false;
    for (const text of [
      "Continue without Signing In",
      "Continue",
      "Get Started",
      "Mark Done",
      "Skip",
    ]) {
      const button = window.getByRole("button", { name: text, exact: true });
      if (await button.isVisible().catch(() => false)) {
        await button.click().catch(() => {});
        await button
          .waitFor({ state: "hidden", timeout: 5_000 })
          .catch(() => {});
        dismissed = true;
        break;
      }
    }
    if (!dismissed) break;
  }
}

async function hasRenderedCanvas(window: Page): Promise<boolean> {
  for (const frame of window.frames()) {
    try {
      const base = await frame.evaluate(() => document.baseURI);
      if (!base.includes("ofk-canvas")) continue;
      return await frame.evaluate(
        () =>
          !!document.querySelector('[data-testid="v2-editor"]') &&
          !document.querySelector('[role="alert"]') &&
          !document.querySelector('[data-testid="v2-webgl-off"]'),
      );
    } catch {
      // Navigating or not ours.
    }
  }
  return false;
}

async function editorFrame(window: Page, marker: string): Promise<Frame> {
  return findFrame(window, (frame) =>
    frame.evaluate(
      (text) =>
        !!document.querySelector(".ProseMirror") &&
        !!document.querySelector(".ProseMirror")?.textContent?.includes(text),
      marker,
    ),
  );
}

test.describe.configure({ timeout: 300_000 });

test.describe("Feature tour samples", () => {
  test("@smoke the Markdown tour opens clean, renders its embeds and saves byte-identical", async () => {
    const tour = await launchTour();
    const { window } = tour.session;
    const staleDispose: string[] = [];
    window.on("console", (message) => {
      if (message.text().includes("OverlayWebview has been disposed")) {
        staleDispose.push(message.text());
      }
    });
    try {
      await closeOnboarding(window);
      await window
        .addStyleTag({
          content: ".notifications-toasts { display: none !important; }",
        })
        .catch(() => {});

      // README.md is the launch file; opening it from the Explorer keeps the
      // Explorer path exercised before the next file.
      await openSample(window, "README.md");
      const readme = await waitForEditor(window);
      await expect(readme.locator(".tiptap.ProseMirror")).toBeVisible({
        timeout: 30_000,
      });
      await expect(readme.locator(".tiptap.ProseMirror")).toContainText(
        "Supported formats at a glance",
      );
      await closeActiveTab(window);

      // 01_writing: welcome note saves untouched.
      const welcomePath = path.join(
        tour.workspaceDir,
        "01_writing",
        "01_welcome_to_flow.md",
      );
      const originalWelcome = fs.readFileSync(welcomePath);
      await openSample(window, "01_writing/01_welcome_to_flow.md");
      const welcome = await editorFrame(window, "Welcome to Flow");
      const welcomeEditor = welcome.locator(".tiptap.ProseMirror");
      await expect(welcomeEditor).toBeVisible({ timeout: 30_000 });
      await expect(welcomeEditor).toContainText("How this tour is organised");
      await window.keyboard.press(`${MOD}+s`);
      await window.waitForTimeout(800);
      expect(fs.readFileSync(welcomePath).equals(originalWelcome)).toBe(true);
      await expect(window.locator(".tab.dirty")).toHaveCount(0);
      await closeActiveTab(window);

      // 01_writing: formatting and blocks note opens cleanly.
      await openSample(window, "01_writing/02_markdown_and_blocks.md");
      const blocks = await editorFrame(window, "Markdown and blocks");
      await expect(blocks.locator(".tiptap.ProseMirror")).toBeVisible({
        timeout: 30_000,
      });
      await expect(blocks.locator(".tiptap.ProseMirror")).toContainText(
        "Quotes and GitHub alerts",
      );
      await closeActiveTab(window);

      // 03_links_and_backlinks.markdown: wikilinks, loaded images, PDF chip.
      const linkedPath = path.join(
        tour.workspaceDir,
        "01_writing",
        "03_links_and_backlinks.markdown",
      );
      const originalLinked = fs.readFileSync(linkedPath);
      await openSample(window, "01_writing/03_links_and_backlinks.markdown");
      const linked = await editorFrame(window, "Links and backlinks");
      const linkedEditor = linked.locator(".tiptap.ProseMirror");
      await expect(linkedEditor).toBeVisible({ timeout: 30_000 });
      await expect(linkedEditor).toContainText("Attachments and files");
      await expect(linkedEditor.locator(".wikilink").first()).toBeVisible();
      await expect
        .poll(
          () =>
            linkedEditor.evaluate((root) =>
              Array.from(root.querySelectorAll("img"))
                .filter((img) =>
                  ["Flow tour map", "Flow note cycle"].includes(img.alt),
                )
                .every(
                  (img) =>
                    (img as HTMLImageElement).complete &&
                    (img as HTMLImageElement).naturalWidth > 0,
                ),
            ),
          { timeout: 15_000 },
        )
        .toBe(true);
      await window.keyboard.press(`${MOD}+s`);
      await window.waitForTimeout(800);
      expect(fs.readFileSync(linkedPath).equals(originalLinked)).toBe(true);
      await expect(window.locator(".tab.dirty")).toHaveCount(0);
      await closeActiveTab(window);

      // 02_diagrams: each image-style link to a diagram file renders a card.
      const mermaidPath = path.join(
        tour.workspaceDir,
        "02_diagrams",
        "01_mermaid.md",
      );
      const originalMermaid = fs.readFileSync(mermaidPath);
      await openSample(window, "02_diagrams/01_mermaid.md");
      const mer = await editorFrame(window, "Publishing sequence");
      const merEditor = mer.locator(".tiptap.ProseMirror");
      const mermaidWrappers = merEditor.locator(
        '.drawing-block-wrapper[data-format="mermaid"]',
      );
      await expect(mermaidWrappers).toHaveCount(2, { timeout: 20_000 });
      // Linked files load lazily as their card scrolls near the viewport.
      await mermaidWrappers.nth(1).scrollIntoViewIfNeeded();
      const mermaidCards = merEditor.locator(
        '.drawing-block-wrapper[data-format="mermaid"] .ui-embed-card[data-embed-type="mermaid"]',
      );
      await expect(mermaidCards).toHaveCount(2, { timeout: 20_000 });
      await expect(
        merEditor.locator(
          '.drawing-block-wrapper[data-format="mermaid"] .mermaid-render-block svg',
        ),
      ).toHaveCount(2, { timeout: 25_000 });
      await window.keyboard.press(`${MOD}+s`);
      await window.waitForTimeout(800);
      expect(fs.readFileSync(mermaidPath).equals(originalMermaid)).toBe(true);
      await expect(window.locator(".tab.dirty")).toHaveCount(0);
      await closeActiveTab(window);

      await openSample(window, "02_diagrams/02_openflowkit.md");
      const ofk = await editorFrame(window, "Meridian Commerce platform");
      await expect(
        ofk.locator(
          '.drawing-block-wrapper[data-format="ofk"] .ofk-linked-preview svg',
        ),
      ).toBeVisible({ timeout: 25_000 });
      await closeActiveTab(window);

      await openSample(window, "02_diagrams/03_bpmn.md");
      const bpmn = await editorFrame(window, "Order fulfilment process");
      await expect(
        bpmn.locator(
          '.drawing-block-wrapper[data-format="bpmn"] .bpmn-block-svg-preview svg',
        ),
      ).toBeVisible({ timeout: 25_000 });
      await closeActiveTab(window);

      await openSample(window, "02_diagrams/04_dmn.md");
      const dmn = await editorFrame(window, "Expense claim approval");
      await expect(
        dmn.locator(
          '.drawing-block-wrapper[data-format="dmn"] .dmn-block-svg-preview svg',
        ),
      ).toBeVisible({ timeout: 25_000 });
      await closeActiveTab(window);

      const drawingPath = path.join(
        tour.workspaceDir,
        "02_diagrams",
        "05_excalidraw.md",
      );
      const originalDrawing = fs.readFileSync(drawingPath);
      await openSample(window, "02_diagrams/05_excalidraw.md");
      const drawing = await editorFrame(window, "Release 2.4 planning board");
      const drawingEditor = drawing.locator(".tiptap.ProseMirror");
      const drawingCard = drawingEditor.locator(
        '.drawing-block-wrapper[data-format="drawing"] .ui-embed-card[data-embed-type="drawing"]',
      );
      await expect(drawingCard).toBeVisible({ timeout: 20_000 });
      await expect(
        drawingEditor.locator(
          '.drawing-block-wrapper[data-format="drawing"] .drawing-block-svg-preview svg',
        ),
      ).toBeVisible({ timeout: 25_000 });
      // A derived preview is not an edit: saving stays byte-identical.
      await window.keyboard.press(`${MOD}+s`);
      await window.waitForTimeout(800);
      expect(fs.readFileSync(drawingPath).equals(originalDrawing)).toBe(true);
      await expect(window.locator(".tab.dirty")).toHaveCount(0);
      await closeActiveTab(window);

      const cliDocs: Array<{
        doc: string;
        marker: string;
        format: string;
        count: number;
      }> = [
        {
          doc: "02_diagrams/06_d2.md",
          marker: "Production topology",
          format: "d2",
          count: 1,
        },
        {
          doc: "02_diagrams/07_graphviz.md",
          marker: "Service dependencies",
          format: "dot",
          count: 2,
        },
      ];
      for (const { doc, marker, format, count } of cliDocs) {
        await openSample(window, doc);
        const frame = await editorFrame(window, marker);
        const wrappers = frame.locator(
          `.drawing-block-wrapper[data-format="${format}"]`,
        );
        await expect(wrappers).toHaveCount(count, { timeout: 20_000 });
        for (let i = 0; i < count; i++) {
          await wrappers.nth(i).scrollIntoViewIfNeeded();
        }
        const cards = frame.locator(
          `.drawing-block-wrapper[data-format="${format}"] .ui-embed-card[data-embed-type="${format}"]`,
        );
        await expect(cards).toHaveCount(count, { timeout: 20_000 });
        for (let i = 0; i < count; i++) {
          const card = cards.nth(i);
          await card.scrollIntoViewIfNeeded();
          await expect(card).toHaveAttribute("data-state", /ready|error/, {
            timeout: 25_000,
          });
          await expect(
            card.locator("img.cli-diagram-svg, .ui-inline-error").first(),
          ).toBeVisible({ timeout: 25_000 });
        }
        await closeActiveTab(window);
      }

      await openSample(window, "02_diagrams/08_drawio.md");
      const drawio = await editorFrame(window, "System context");
      await expect
        .poll(
          () =>
            drawio.locator(".tiptap.ProseMirror").evaluate((root) => {
              const img = root.querySelector(
                'img[alt="Meridian Commerce system context"]',
              ) as HTMLImageElement | null;
              return img ? img.complete && img.naturalWidth > 0 : false;
            }),
          { timeout: 15_000 },
        )
        .toBe(true);
      await closeActiveTab(window);

      await openSample(window, "04_forms/01_forms.md");
      const form = await editorFrame(window, "Incident intake form");
      const formEmbed = form.locator(
        '.drawing-block-wrapper[data-format="form"] .ui-embed-card[data-embed-type="form"]',
      );
      await expect(formEmbed).toHaveCount(1, { timeout: 20_000 });
      await expect(formEmbed.locator("[data-form-live] .fjs-form")).toBeVisible(
        { timeout: 25_000 },
      );
      await expect(formEmbed.locator("[data-form-live]")).toContainText(
        "Report incident",
      );
      await closeActiveTab(window);

      await openSample(window, "03_office/04_spreadsheets.md");
      const sheets = await editorFrame(window, "Inline spreadsheet block");
      await expect(
        sheets.locator('.ui-embed-card[data-embed-type="spreadsheet"]').first(),
      ).toBeVisible({ timeout: 25_000 });
      await closeActiveTab(window);

      expect(staleDispose).toEqual([]);
    } finally {
      await tour.close();
    }
  });

  test("@smoke opens every viewer and editor sample with its Flow surface", async () => {
    const tour = await launchTour();
    const { window } = tour.session;
    const consoleProblems: string[] = [];
    window.on("console", (message) => {
      const text = message.text();
      if (
        message.type() === "error" &&
        /OverlayWebview|ICCBased|esm\.sh/i.test(text)
      ) {
        consoleProblems.push(text);
      }
    });
    try {
      await closeOnboarding(window);
      await window
        .addStyleTag({
          content: ".notifications-toasts { display: none !important; }",
        })
        .catch(() => {});
      await closeActiveTab(window); // README.md launch tab

      await openSample(
        window,
        "03_office/media/01_projects_information_standard.docx",
      );
      const docx = await findFrame(window, (frame) =>
        frame.evaluate(
          () =>
            !!document.querySelector(".office-viewer-host canvas") &&
            !!document.body.textContent?.includes(
              "01_projects_information_standard.docx",
            ),
        ),
      );
      await expect(docx.locator(".office-page-count")).toHaveText(
        /\/\s*[2-9]\d*/,
        { timeout: 20_000 },
      );
      await expect(docx.locator(".office-viewer-host")).toContainText(
        /Information Standard|Employer/i,
      );
      await docx.getByRole("button", { name: "Next page" }).click();
      await expect(docx.locator(".office-page-input")).toHaveValue("2");
      await closeActiveTab(window);

      await openSample(window, "03_office/media/02_mapping_your_stack.pptx");
      const pptx = await findFrame(window, (frame) =>
        frame.evaluate(
          () =>
            !!document.querySelector(".office-viewer-host canvas") &&
            !!document.body.textContent?.includes("02_mapping_your_stack.pptx"),
        ),
      );
      await expect(pptx.locator(".office-page-count")).toHaveText("/ 20", {
        timeout: 25_000,
      });
      await pptx.getByRole("button", { name: "Next slide" }).click();
      await expect(pptx.locator(".office-page-input")).toHaveValue("2");
      await closeActiveTab(window);

      await openSample(window, "03_office/media/03_yosemite_brochure.pdf");
      const pdf = await findFrame(window, (frame) =>
        frame.evaluate(
          () =>
            !!document.querySelector(".pdfViewer .page canvas") &&
            !!document.body.textContent?.includes("03_yosemite_brochure.pdf"),
        ),
      );
      await expect(pdf.locator(".pdf-page-count")).toHaveText("/ 2", {
        timeout: 25_000,
      });
      await expect(
        pdf.locator(".page[data-page-number='1'] .textLayer"),
      ).toContainText("Yosemite", { timeout: 15_000 });
      await pdf.locator(".pdf-page-input").fill("2");
      await pdf.locator(".pdf-page-input").press("Enter");
      await expect(pdf.locator(".pdf-page-input")).toHaveValue("2");
      await closeActiveTab(window);

      await openSample(
        window,
        "03_office/media/04_grow_evaluation_framework.xlsx",
      );
      const xlsx = await findFrame(window, (frame) =>
        frame.evaluate(
          () =>
            !!document.querySelector("#ironcalc-root") &&
            !!document.body.textContent?.includes(
              "04_grow_evaluation_framework.xlsx",
            ),
        ),
      );
      await expect(xlsx.locator("#ironcalc-root")).toBeVisible({
        timeout: 35_000,
      });
      await expect(
        xlsx.locator("[data-slot='actions'] .ui-button-primary"),
      ).toBeEnabled({
        timeout: 25_000,
      });
      await closeActiveTab(window);

      await openSample(window, "03_office/media/06_regional_field_metrics.tsv");
      const tsv = await findFrame(window, (frame) =>
        frame.evaluate(
          () =>
            !!document.querySelector("#ironcalc-root") &&
            !!document.body.textContent?.includes(
              "06_regional_field_metrics.tsv",
            ),
        ),
      );
      await expect(tsv.locator("#ironcalc-root")).toBeVisible({
        timeout: 20_000,
      });
      await closeActiveTab(window);

      await openSample(window, "03_office/media/05_q4_launch_budget.csv");
      const csv = await findFrame(window, (frame) =>
        frame.evaluate(
          () =>
            !!document.querySelector("#ironcalc-root") &&
            !!document.body.textContent?.includes("05_q4_launch_budget.csv"),
        ),
      );
      await expect(csv.locator("#ironcalc-root")).toBeVisible({
        timeout: 20_000,
      });
      await closeActiveTab(window);

      await openSample(window, "02_diagrams/media/03_openflowkit_platform.ofk");
      const ofk = await findFrame(window, (frame) =>
        frame.evaluate(
          () =>
            !!document.querySelector(".cli-diagram-editor") &&
            !!document.body.textContent?.includes(
              "03_openflowkit_platform.ofk",
            ),
        ),
      );
      await expect(ofk.locator(".cli-diagram-preview svg")).toBeVisible({
        timeout: 25_000,
      });
      const viewPicker = ofk.locator("select.ofk-view-picker");
      await expect(viewPicker).toBeVisible({ timeout: 20_000 });
      expect(await viewPicker.locator("option").count()).toBeGreaterThanOrEqual(
        2,
      );
      await viewPicker.selectOption({ index: 1 });
      await expect(ofk.locator(".cli-diagram-preview svg")).toBeVisible({
        timeout: 20_000,
      });
      await ofk.getByRole("button", { name: "Edit source" }).click();
      await expect(ofk.locator(".cli-diagram-source")).toHaveValue(
        /architecture/,
      );
      await closeActiveTab(window);

      await openSample(
        window,
        "02_diagrams/media/05_bpmn_order_fulfilment.bpmn",
      );
      const bpmn = await findFrame(window, (frame) =>
        frame.evaluate(() => !!document.querySelector(".bpmn-panel-root")),
      );
      await expect(bpmn.locator("#bpmn-canvas svg").first()).toBeVisible({
        timeout: 25_000,
      });
      await expect(bpmn.locator(".bpmn-panel-root")).toContainText(
        "Stock available?",
      );
      await closeActiveTab(window);

      await openSample(window, "02_diagrams/media/06_dmn_expense_approval.dmn");
      const dmn = await findFrame(window, (frame) =>
        frame.evaluate(() => !!document.querySelector(".dmn-panel-root")),
      );
      await expect(dmn.locator(".dmn-panel-root")).toContainText(
        "DMN decision",
      );
      await expect(dmn.locator("#dmn-canvas .djs-element").first()).toBeVisible(
        { timeout: 25_000 },
      );
      await closeActiveTab(window);

      await openSample(window, "04_forms/media/01_incident_intake.form");
      const form = await findFrame(window, (frame) =>
        frame.evaluate(() => !!document.querySelector(".form-panel-root")),
      );
      await expect(form.locator(".form-panel-root")).toContainText("Form");
      await expect(
        form.locator("#form-canvas .fjs-editor-container"),
      ).toBeVisible({ timeout: 25_000 });
      await expect(form.locator(".fjs-palette")).toBeVisible();
      await expect(form.locator(".fjs-form-container")).toContainText(
        "Your name",
      );
      await closeActiveTab(window);

      await openSample(
        window,
        "02_diagrams/media/07_excalidraw_release_planning.excalidraw",
      );
      const drawing = await findFrame(window, (frame) =>
        frame.evaluate(
          () => !!document.querySelector(".drawing-panel-root .excalidraw"),
        ),
      );
      await expect(drawing.locator(".drawing-panel-root")).toContainText(
        "07_excalidraw_release_planning.excalidraw",
      );
      await expect(drawing.locator(".excalidraw canvas").first()).toBeVisible({
        timeout: 25_000,
      });
      await closeActiveTab(window);

      const cliEditors: Array<{ file: string; source: RegExp }> = [
        {
          file: "02_diagrams/media/08_d2_production_topology.d2",
          source: /direction:\s*right/,
        },
        {
          file: "02_diagrams/media/09_graphviz_service_dependencies.dot",
          source: /digraph/,
        },
        {
          file: "02_diagrams/media/10_graphviz_release_pipeline.gv",
          source: /digraph/,
        },
      ];
      for (const { file, source } of cliEditors) {
        const name = file.split("/").pop()!;
        await openSample(window, file);
        const cli = await findFrame(window, (frame) =>
          frame.evaluate(
            (fileName) =>
              !!document.querySelector(".cli-diagram-editor") &&
              !!document.body.textContent?.includes(fileName),
            name,
          ),
        );
        await expect(cli.locator(".cli-diagram-editor")).toBeVisible();
        await cli
          .getByRole("button", { name: "Edit source" })
          .click({ timeout: 10_000 });
        await expect(cli.locator(".cli-diagram-source")).toHaveValue(source);
        await expect(
          cli.locator("img.cli-diagram-svg, .ui-inline-error").first(),
        ).toBeVisible({ timeout: 25_000 });
        await cli
          .getByRole("button", { name: "Show preview only" })
          .click({ timeout: 10_000 });
        await closeActiveTab(window);
      }

      expect(consoleProblems).toEqual([]);
    } finally {
      await tour.close();
    }
  });

  test("@smoke opens the HTML outlines, previews and the OpenFlowKit canvas", async () => {
    const tour = await launchTour();
    const { window } = tour.session;
    const disposeErrors: string[] = [];
    window.on("console", (message) => {
      if (message.text().includes("OverlayWebview has been disposed")) {
        disposeErrors.push(message.text());
      }
    });
    try {
      await closeOnboarding(window);
      await window
        .addStyleTag({
          content: ".notifications-toasts { display: none !important; }",
        })
        .catch(() => {});
      await closeActiveTab(window); // README.md launch tab

      // 01_quarterly_business_review.html: 8 slides in Flow Outline.
      await openSample(
        window,
        "05_outlines/media/01_quarterly_business_review.html",
      );
      const deck = await findFrame(window, (frame) =>
        frame.evaluate(() => document.querySelectorAll(".ho-group").length > 0),
      );
      await expect(deck.locator(".ho-group[data-kind='slide']")).toHaveCount(
        8,
        { timeout: 25_000 },
      );
      await expect(deck.locator("body")).toContainText(/8 slides/);
      await closeActiveTab(window);

      // 02_field_notes.htm: 3 slides and the local SVG image in the preview.
      await openSample(window, "05_outlines/media/02_field_notes.htm");
      const page = await findFrame(window, (frame) =>
        frame.evaluate(() => document.querySelectorAll(".ho-group").length > 0),
      );
      await expect(page.locator(".ho-group[data-kind='slide']")).toHaveCount(
        3,
        { timeout: 25_000 },
      );
      const pagePreview = await findFrame(window, (frame) =>
        frame.evaluate(
          () =>
            !!document.querySelector(".slide.active") &&
            !!document.body.textContent?.includes("Doncaster"),
        ),
      );
      await expect
        .poll(
          () =>
            pagePreview.evaluate(
              () =>
                (document.querySelector("img") as HTMLImageElement | null)
                  ?.naturalWidth ?? 0,
            ),
          { timeout: 15_000 },
        )
        .toBeGreaterThan(0);
      await closeActiveTab(window);

      // 04_openflowkit_platform.openflow.json: canvas when the bundle is built,
      // otherwise a clean text-editor fallback without an "OverlayWebview" error.
      await openSample(
        window,
        "02_diagrams/media/04_openflowkit_platform.openflow.json",
      );
      if (REQUIRE_CANVAS) {
        expect(
          HAS_CANVAS_BUNDLE,
          "FLOW_REQUIRE_OFK_CANVAS=1 requires dist/ofk-canvas/index.html",
        ).toBe(true);
      }
      if (HAS_CANVAS_BUNDLE) {
        await expect
          .poll(() => hasRenderedCanvas(window), { timeout: 30_000 })
          .toBe(true);
        const canvasFrame = await findFrame(window, async (frame) => {
          try {
            return (await frame.evaluate(() => document.baseURI)).includes(
              "ofk-canvas",
            );
          } catch {
            return false;
          }
        });
        await expect(
          canvasFrame.locator('[data-testid="v2-canvas"] canvas').first(),
        ).toBeVisible({ timeout: 15_000 });
        await expect
          .poll(() => canvasFrame.locator("body").innerText(), {
            timeout: 15_000,
          })
          .toContain("Meridian Commerce Platform");
      } else {
        await expect(window.locator(".monaco-editor").first()).toBeVisible({
          timeout: 20_000,
        });
        await expect(window.locator(".monaco-dialog-box")).toHaveCount(0);
        await expect(window.locator(".tab.dirty")).toHaveCount(0);
      }
      expect(disposeErrors).toEqual([]);
      await closeActiveTab(window);

      // .drawio.svg: image preview.
      await openSample(
        window,
        "02_diagrams/media/11_drawio_system_context.drawio.svg",
      );
      await expect(
        window.locator(".editor-group-container img").first(),
      ).toBeVisible({ timeout: 20_000 });
      await closeActiveTab(window);

      // .drawio: plain XML text editor.
      await openSample(
        window,
        "02_diagrams/media/12_drawio_system_context.drawio",
      );
      await expect(window.locator(".monaco-editor").first()).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        window.locator(".monaco-editor .view-lines").first(),
      ).toContainText("mxfile");
      await closeActiveTab(window);

      // Working media images open in the VS Code image preview.
      for (const file of [
        "01_writing/media/01_tour_map.png",
        "01_writing/media/02_flow_cycle.svg",
      ]) {
        await openSample(window, file);
        await expect(
          window.locator(".editor-group-container img").first(),
        ).toBeVisible({ timeout: 20_000 });
        await closeActiveTab(window);
      }

      // Every chapter guide note opens in the Flow editor.
      for (const doc of GUIDE_DOCS) {
        await openSample(window, doc);
        const editor = await waitForEditor(window);
        await expect(editor.locator(".tiptap.ProseMirror")).toBeVisible({
          timeout: 30_000,
        });
        await closeActiveTab(window);
      }
      expect(disposeErrors).toEqual([]);
    } finally {
      await tour.close();
    }
  });
});
