import { test, expect, Page } from "@playwright/test";

/**
 * Test that tables collapse to their content width, not stretch to full window width.
 * This verifies the fix for the tableWrapper CSS issue.
 */

async function waitForEditor(page: Page) {
  await page.waitForFunction(() => (window as any).editorAPI?.isReady(), {
    timeout: 10_000,
  });
}

async function setMarkdown(page: Page, md: string) {
  await page.evaluate((content: string) => {
    (window as any).editorAPI.setMarkdown(content);
  }, md);
}

test("@smoke table should collapse to contents, not stretch full width", async ({
  page,
}) => {
  // Create a simple test note with a narrow table
  const tableMarkdown = `# Test Table

| Category | Examples |
|----------|----------|
| Project | [PROJECT_NAME], [PROJECT_CODE] |
| People | [STAKEHOLDER_ROLE], [USER_ROLE] |`;

  await page.goto("/");
  await waitForEditor(page);
  await setMarkdown(page, tableMarkdown);

  // Wait for table to be rendered
  await page.waitForSelector("table", { timeout: 2000 });

  // Get the table element
  const table = page.locator("table").first();

  // Get dimensions
  const tableBoundingBox = await table.boundingBox();

  if (!tableBoundingBox) {
    throw new Error("Could not get table dimensions");
  }

  console.log("Table bounding box:", tableBoundingBox);

  // The table should NOT stretch to full window width
  // A table with narrow content should be much smaller than the viewport
  const viewportWidth = page.viewportSize()?.width || 1280;

  console.log(
    `Table width: ${tableBoundingBox.width}px out of viewport ${viewportWidth}px`,
  );

  // The table should take up less than 70% of the viewport width
  // (allowing some margin for editor padding)
  expect(tableBoundingBox.width).toBeLessThan(viewportWidth * 0.7);
});

test("@smoke production CSS keeps compact tables by default and stretches them when table.fullWidth is enabled", async ({
  page,
}) => {
  await page.goto("/syntax-roundtrip.html");
  await page.waitForFunction(() =>
    Boolean(
      (
        window as unknown as { editorAPI?: { isReady?: () => boolean } }
      ).editorAPI?.isReady?.(),
    ),
  );
  await setMarkdown(page, `| A | B |\n|---|---|\n| Short | Text |`);
  await page.waitForSelector("table", { timeout: 2000 });

  const widths = () =>
    page.evaluate(() => {
      const wrapper = document.querySelector(".tableWrapper");
      const table = document.querySelector("table");
      const editor = document.querySelector(".ProseMirror");
      if (!wrapper || !table || !editor) throw new Error("table missing");
      return {
        wrapper: wrapper.getBoundingClientRect().width,
        table: table.getBoundingClientRect().width,
        editor: editor.getBoundingClientRect().width,
      };
    });

  const compact = await widths();
  expect(compact.table).toBeLessThan(compact.editor * 0.7);
  expect(compact.wrapper).toBeLessThan(compact.editor * 0.7);

  await page.evaluate(() => {
    document.documentElement.dataset.tableFullWidth = "enabled";
  });
  const full = await widths();
  expect(full.wrapper).toBeGreaterThan(full.editor * 0.9);
  expect(full.table).toBeGreaterThan(full.editor * 0.9);
});

test("@smoke narrow table should be compact", async ({ page }) => {
  const tableMarkdown = `| A | B |
|---|---|
| Short | Text |`;

  // Capture console logs
  const consoleLogs: string[] = [];
  page.on("console", (msg) => {
    console.log("BROWSER:", msg.text());
    consoleLogs.push(msg.text());
  });

  await page.goto("/");
  await waitForEditor(page);

  // Add a small delay to let editor fully initialize
  await page.waitForTimeout(1000);

  await setMarkdown(page, tableMarkdown);

  await page.waitForSelector("table", { timeout: 2000 });

  const table = page.locator("table").first();

  // Check detailed inline style
  const styleInfo = await table.evaluate((el) => {
    return {
      inlineStyleAttr: el.getAttribute("style"),
      inlineStyleDisplay: el.style.display,
      inlineStyleWidth: el.style.width,
      computedDisplay: window.getComputedStyle(el).display,
      computedWidth: window.getComputedStyle(el).width,
    };
  });

  console.log("[TEST] Style info:", JSON.stringify(styleInfo, null, 2));
  console.log("[TEST] Browser logs:", consoleLogs.join("\n"));

  const boundingBox = await table.boundingBox();

  if (!boundingBox) {
    throw new Error("Could not get table dimensions");
  }

  console.log("[TEST] Table bounding box width:", boundingBox.width);
  expect(boundingBox.width).toBeLessThan(300);
});
