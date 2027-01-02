/**
 * Shared text-diagram workbench for linked text files (spec 276): split
 * preview/source, live preview, explicit Save with revision, missing-CLI
 * install UI and line diagnostics with the source still editable.
 */
import { test, expect, type Page } from "@playwright/test";

const PAGE_URL = "/cli-diagram-panel.html";

interface PostedMessage {
  type: string;
  requestId?: string;
  formatId?: string;
  source?: string;
  text?: string;
  expectedRevision?: string;
  expectedSource?: string;
  recheck?: boolean;
}

async function nextMessage(page: Page, type: string): Promise<PostedMessage> {
  const handle = await page.waitForFunction(
    (wanted) =>
      (window as unknown as { __posted: PostedMessage[] }).__posted.find(
        (m) => m.type === wanted,
      ),
    type,
  );
  const message = (await handle.jsonValue()) as PostedMessage;
  await page.evaluate((requestId) => {
    const posted = (window as unknown as { __posted: PostedMessage[] })
      .__posted;
    const index = posted.findIndex((m) => m.requestId === requestId);
    if (index >= 0) posted.splice(index, 1);
  }, message.requestId ?? "");
  return message;
}

async function send(
  page: Page,
  message: Record<string, unknown>,
): Promise<void> {
  await page.evaluate((msg) => window.postMessage(msg, "*"), message);
}

async function replyRendered(
  page: Page,
  message: PostedMessage,
  result: unknown,
): Promise<void> {
  await send(page, {
    type: "cliDiagramRendered",
    requestId: message.requestId,
    result,
  });
}

async function openWithFailure(page: Page, error: Record<string, unknown>) {
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.goto(PAGE_URL);
  const request = await nextMessage(page, "cliDiagramRender");
  await replyRendered(page, request, { ok: false, error });
}

test.describe("CLI diagram file editor @smoke", () => {
  test("opens split with live preview, Save with revision and saved status", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.goto(PAGE_URL);
    const request = await nextMessage(page, "cliDiagramRender");
    expect(request.source).toBe("a -> b");
    await replyRendered(page, request, {
      ok: true,
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="#eef"/></svg>',
    });

    await expect(page.locator(".cli-diagram-preview svg")).toBeVisible();
    await expect(page.locator(".cli-diagram-source-pane")).toBeVisible();
    const source = page.locator(".cli-diagram-source");
    await expect(source).toHaveValue("a -> b");
    const save = page.getByRole("button", { name: "Save", exact: true });
    await expect(save).toBeDisabled();
    await expect(page.locator(".text-workbench-status")).toHaveText("Saved");

    await source.fill("a -> b -> c");
    await expect(page.locator(".text-workbench-status")).toHaveText(
      "Unsaved changes",
    );
    await expect(save).toBeEnabled();
    const changed = await nextMessage(page, "textDiagramChanged");
    expect(changed.text).toBe("a -> b -> c");
    const rerender = await nextMessage(page, "cliDiagramRender");
    expect(rerender.source).toBe("a -> b -> c");
    await replyRendered(page, rerender, { ok: true, svg: "<svg/>" });

    await save.click();
    const saved = await nextMessage(page, "textDiagramSave");
    expect(saved.text).toBe("a -> b -> c");
    expect(saved.expectedRevision).toBeUndefined();
    await send(page, {
      type: "textDiagramSaved",
      ok: true,
      savedText: "a -> b -> c",
      revision: "rev-2",
    });
    await expect(page.locator(".text-workbench-status")).toHaveText("Saved");
    await expect(save).toBeDisabled();

    // External/native editor change updates the workbench in place.
    await send(page, {
      type: "textDiagramDocumentUpdate",
      text: "from git",
      revision: "rev-3",
    });
    await expect(source).toHaveValue("from git");
    const updated = await nextMessage(page, "cliDiagramRender");
    expect(updated.source).toBe("from git");
    await replyRendered(page, updated, {
      ok: true,
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60"/></svg>',
    });
    await expect(page.locator(".cli-diagram-preview svg")).toBeVisible();
  });

  test("reports a revision conflict without losing edits", async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.goto(PAGE_URL);
    const request = await nextMessage(page, "cliDiagramRender");
    await replyRendered(page, request, {
      ok: true,
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60"/></svg>',
    });
    const source = page.locator(".cli-diagram-source");
    await source.fill("changed locally");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    const saved = await nextMessage(page, "textDiagramSave");
    expect(saved.text).toBe("changed locally");
    await send(page, {
      type: "textDiagramSaved",
      ok: false,
      conflict: true,
      error: "The file changed on disk since it was opened. Nothing was saved.",
    });
    await expect(page.locator(".text-workbench-status")).toHaveText("Conflict");
    await expect(page.locator(".text-workbench-error")).toContainText(
      "changed on disk",
    );
    await expect(source).toHaveValue("changed locally");
    await expect(source).toBeEditable();
  });

  test("Cmd/Ctrl+S saves and Edit in IDE posts the action and collapses the source pane", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.goto(PAGE_URL);
    const request = await nextMessage(page, "cliDiagramRender");
    await replyRendered(page, request, {
      ok: true,
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60"/></svg>',
    });
    await page.locator(".cli-diagram-source").fill("keyboard save");
    await page.locator(".diagram-viewer-viewport").focus();
    await page.keyboard.press("ControlOrMeta+s");
    const saved = await nextMessage(page, "textDiagramSave");
    expect(saved.text).toBe("keyboard save");
    await page.getByRole("button", { name: "Edit in IDE" }).click();
    const opened = await nextMessage(page, "textDiagramOpenSource");
    expect(opened.type).toBe("textDiagramOpenSource");
    await expect(page.locator(".cli-diagram-source-pane")).toBeHidden();
  });

  test("conflict offers Reload from disk and applies the host source update", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.goto(PAGE_URL);
    const request = await nextMessage(page, "cliDiagramRender");
    await replyRendered(page, request, {
      ok: true,
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60"/></svg>',
    });
    const source = page.locator(".cli-diagram-source");
    await source.fill("changed locally");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await nextMessage(page, "textDiagramSave");
    await send(page, {
      type: "textDiagramSaved",
      ok: false,
      conflict: true,
      error: "The file changed on disk since it was opened. Nothing was saved.",
    });
    await expect(page.locator(".text-workbench-error")).toContainText(
      "changed on disk",
    );
    await page.getByRole("button", { name: "Reload from disk" }).click();
    const reload = await nextMessage(page, "textDiagramReload");
    expect(reload.type).toBe("textDiagramReload");
    await send(page, {
      type: "textDiagramDocumentUpdate",
      text: "from disk",
      revision: "rev-9",
    });
    const rerender = await nextMessage(page, "cliDiagramRender");
    expect(rerender.source).toBe("from disk");
    await replyRendered(page, rerender, {
      ok: true,
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60"/></svg>',
    });
    await expect(source).toHaveValue("from disk");
    await expect(page.locator(".text-workbench-status")).toHaveText("Saved");
    await expect(page.locator(".text-workbench-error")).toBeEmpty();
  });

  test("opens a .mmd file with the Mermaid adapter and edits source in place", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.goto(`${PAGE_URL}#mermaid`);

    const svg = page.locator(".cli-diagram-preview svg.cli-diagram-svg");
    await expect(svg).toBeVisible();
    await expect(svg).toContainText("Website Redesign");
    const posted = await page.evaluate(
      () => (window as unknown as { __posted: PostedMessage[] }).__posted,
    );
    expect(posted.some((m) => m.type === "cliDiagramRender")).toBe(false);

    const source = page.locator(".cli-diagram-source");
    await expect(source).toBeVisible();
    await expect(source).toHaveValue(
      "flowchart TD\n  A[Website Redesign] --> B[Launch]",
    );

    await source.fill("flowchart TD\n  A[Q1 Roadmap] --> B[Launch]");
    const changed = await nextMessage(page, "textDiagramChanged");
    expect(changed.text).toBe("flowchart TD\n  A[Q1 Roadmap] --> B[Launch]");
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (window as unknown as { __mermaidRenders: string[] })
              .__mermaidRenders.length,
        ),
      )
      .toBeGreaterThan(1);

    await source.fill("BROKEN");
    await expect(page.locator(".ui-inline-error-title")).toContainText(
      "Mermaid could not render this diagram",
    );
    await expect(source).toBeEditable();
    await source.fill("flowchart TD\n  A --> B");
    await expect(svg).toBeVisible();
  });

  test("offers Open download page and Check again for a missing CLI", async ({
    page,
  }) => {
    await openWithFailure(page, {
      code: "not-installed",
      message: "D2 CLI is not installed",
      reason: "d2 was not found on PATH",
      diagnostics: [],
      formatId: "d2",
      cliName: "D2",
      docsUrl: "https://d2lang.com/tour/install",
    });

    await expect(page.locator(".ui-inline-error-title")).toContainText(
      "D2 CLI is not installed",
    );
    await expect(page.getByRole("button", { name: "Install D2" })).toHaveCount(
      0,
    );
    await expect(page.locator(".ui-inline-error-hint")).toContainText(
      "Install it from the download page or your package manager, then choose Check again.",
    );
    await expect(
      page.getByRole("button", { name: "Open download page" }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Open download page" }).click();
    const docs = await nextMessage(page, "cliDiagramOpenDocs");
    expect(docs.formatId).toBe("d2");

    await page.getByRole("button", { name: "Check again" }).click();
    const recheck = await nextMessage(page, "cliDiagramRender");
    expect(recheck.recheck).toBe(true);
    await replyRendered(page, recheck, {
      ok: true,
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40"/></svg>',
    });
    await expect(page.locator(".cli-diagram-preview svg")).toBeVisible();
  });

  test("unknown format shows an InlineError with a next step", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.goto(`${PAGE_URL}#unknown`);
    await expect(page.locator(".ui-inline-error-title")).toHaveText(
      "Unknown diagram format",
    );
    await expect(page.locator(".ui-inline-error-hint")).toContainText(
      "rename it with a supported diagram extension",
    );
    const posted = await page.evaluate(
      () => (window as unknown as { __posted: PostedMessage[] }).__posted,
    );
    expect(posted.some((m) => m.type === "cliDiagramRender")).toBe(false);
  });

  test("has no duplicate overflow menu actions at wide width", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.goto(PAGE_URL);
    const request = await nextMessage(page, "cliDiagramRender");
    await replyRendered(page, request, {
      ok: true,
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="#eef"/></svg>',
    });
    await expect(
      page.locator(".ui-panel-shell-overflow .ui-menu-trigger"),
    ).toBeHidden();
    const save = page.getByRole("button", { name: "Save", exact: true });
    await expect(save).toBeVisible();
    await page.locator(".cli-diagram-source").fill("dirty");
    await expect(save).toBeEnabled();
    await expect
      .poll(() => save.evaluate((el) => getComputedStyle(el).backgroundColor))
      .toBe("rgb(21, 93, 255)");
    const style = await save.evaluate((el) => {
      const s = getComputedStyle(el);
      return {
        fg: s.color,
        weight: Number(s.fontWeight),
        icon: Boolean(el.querySelector(".phosphor-icon")),
      };
    });
    expect(style.fg).toBe("rgb(255, 255, 255)");
    expect(style.weight).toBeGreaterThanOrEqual(600);
    expect(style.icon).toBe(true);
  });

  test("shows folded-only overflow actions at a narrow width", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 260, height: 700 });
    await page.goto(PAGE_URL);
    const request = await nextMessage(page, "cliDiagramRender");
    await replyRendered(page, request, {
      ok: true,
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="#eef"/></svg>',
    });
    const trigger = page.locator(".ui-panel-shell-overflow .ui-menu-trigger");
    await expect(trigger).toBeVisible();
    await trigger.click();
    const menu = page.locator(".ui-menu-floating");
    await expect(menu).toBeVisible();
    const labels = await menu.locator(".ui-menu-item").allTextContents();
    expect(labels.length).toBeGreaterThan(0);
    const visibleLabels = await page
      .locator(".ui-panel-shell-header button:visible")
      .evaluateAll((nodes) =>
        nodes.map((n) => n.textContent?.trim() ?? "").filter(Boolean),
      );
    for (const label of labels) {
      expect(visibleLabels).not.toContain(label.trim());
    }
    const zoomIn = menu.locator(".ui-menu-item", { hasText: "Zoom in" });
    await expect(zoomIn).toBeVisible();
    await zoomIn.first().click();
    await expect(page.locator(".cli-diagram-zoom-readout")).not.toHaveText(
      "100%",
    );
  });

  test("shows render errors with line diagnostics and keeps the source editable", async ({
    page,
  }) => {
    await openWithFailure(page, {
      code: "render-failed",
      message: "D2 could not render this diagram",
      reason: "line 2: bad edge",
      detail: "Error: line 2: bad edge",
      diagnostics: [{ line: 2, message: "line 2: bad edge" }],
      formatId: "d2",
      cliName: "D2",
      docsUrl: "https://d2lang.com/tour/install",
    });

    await expect(page.locator(".ui-inline-error-title")).toHaveText(
      "D2 could not render this diagram",
    );
    await expect(page.locator(".cli-diagram-error-detail")).toHaveText(
      "Error: line 2: bad edge",
    );
    await expect(
      page.locator(".ofk-problems[aria-label='Diagram problems'] li"),
    ).toHaveText("Line 2: line 2: bad edge");
    await expect(page.locator(".cli-diagram-source")).toBeEditable();
    await page.getByRole("button", { name: "Retry" }).click();
    const retry = await nextMessage(page, "cliDiagramRender");
    expect(retry.recheck).toBeUndefined();
    await replyRendered(page, retry, {
      ok: true,
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40"/></svg>',
    });
    await expect(page.locator(".cli-diagram-preview svg")).toBeVisible();
  });
});
