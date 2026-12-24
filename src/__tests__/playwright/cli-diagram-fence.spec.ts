/**
 * CLI diagram fence card in the production editor: missing-tool error actions
 * stay clickable under the hover toolbar, Open download page posts the docs
 * request, and Check again rechecks the host CLI probe.
 */
import { test, expect, type Page } from "@playwright/test";

interface PostedMessage {
  type?: string;
  requestId?: string;
  formatId?: string;
  source?: string;
  recheck?: boolean;
}

interface HarnessWindow extends Window {
  editorAPI?: {
    isReady(): boolean;
    setMarkdown(md: string): void;
  };
  __posted: PostedMessage[];
}

async function nextMessage(page: Page, type: string): Promise<PostedMessage> {
  const handle = await page.waitForFunction((wanted) => {
    const posted = (window as unknown as HarnessWindow).__posted;
    const index = posted.findIndex((m) => m.type === wanted);
    return index >= 0 ? index + 1 : 0;
  }, type);
  const at = (await handle.jsonValue()) as number;
  return page.evaluate(
    ({ at, wanted }) => {
      const posted = (window as unknown as HarnessWindow).__posted;
      const i = posted.findIndex(
        (m, idx) => idx >= at - 1 && m.type === wanted,
      );
      if (i < 0) throw new Error(`No ${wanted} message`);
      return posted.splice(i, 1)[0];
    },
    { at, wanted: type },
  );
}

async function replyRendered(
  page: Page,
  requestId: string,
  result: unknown,
): Promise<void> {
  await page.evaluate(
    ({ requestId, result }) => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "cliDiagramRendered", requestId, result },
        }),
      );
    },
    { requestId, result },
  );
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as HarnessWindow;
    w.__posted = [];
    (w as unknown as { vscode: unknown }).vscode = {
      postMessage: (msg: PostedMessage) => w.__posted.push(msg),
    };
  });
  await page.goto("/syntax-roundtrip.html");
  await page.waitForFunction(
    () => (window as unknown as HarnessWindow).editorAPI?.isReady() === true,
    undefined,
    { timeout: 10_000 },
  );
});

test("CLI diagram error card: actions clear the toolbar, download page opens, Check again rechecks @smoke", async ({
  page,
}) => {
  await page.evaluate(() => {
    (window as unknown as HarnessWindow).editorAPI?.setMarkdown(
      "```dot\ndigraph { a -> b }\n```\n",
    );
  });
  const render = await nextMessage(page, "cliDiagramRender");
  expect(render.formatId).toBe("dot");
  await replyRendered(page, render.requestId!, {
    ok: false,
    error: {
      code: "not-installed",
      message: "Graphviz DOT CLI is not installed",
      reason: "dot was not found on PATH",
      diagnostics: [],
      formatId: "dot",
      cliName: "Graphviz DOT",
      docsUrl: "https://graphviz.org/download/",
    },
  });

  const card = page.locator(".ProseMirror .dot-split-wrapper").first();
  await expect(card).toHaveAttribute("data-state", "error");
  await expect(card.locator(".ui-inline-error-title")).toHaveText(
    "Graphviz DOT CLI is not installed",
  );
  await expect(
    card.getByRole("button", { name: "Install Graphviz DOT" }),
  ).toHaveCount(0);
  await expect(card.locator(".ui-inline-progress")).toHaveCount(0);

  // More lists Edit inline only; the download page lives on the error card.
  await card.hover();
  const toolbar = card.locator(".ui-embed-card-toolbar");
  await expect(toolbar).toBeVisible();
  await card.locator('[data-action="more"]').click();
  await expect(
    page.getByRole("menuitem", { name: "Edit inline" }),
  ).toBeVisible();
  await expect(
    page.getByRole("menuitem", { name: "Open download page" }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");

  const downloadButton = card.getByRole("button", {
    name: "Open download page",
  });
  const buttonBox = await downloadButton.boundingBox();
  const toolbarBox = await toolbar.boundingBox();
  expect(buttonBox).not.toBeNull();
  expect(toolbarBox).not.toBeNull();
  expect(buttonBox!.y).toBeGreaterThanOrEqual(
    toolbarBox!.y + toolbarBox!.height,
  );
  await downloadButton.click();
  const docs = await nextMessage(page, "cliDiagramOpenDocs");
  expect(docs.formatId).toBe("dot");

  await card.getByRole("button", { name: "Check again" }).click();
  const recheck = await nextMessage(page, "cliDiagramRender");
  expect(recheck.recheck).toBe(true);
  await replyRendered(page, recheck.requestId!, {
    ok: true,
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#eef"/></svg>',
  });
  await expect(card.locator("img.cli-diagram-svg")).toBeVisible();
});
