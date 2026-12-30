/**
 * Preview-first diagram file editor (flow.cliDiagram): opens on the
 * rendered preview, Edit source reveals the editable pane, a missing CLI
 * points at its download page and offers Check again, and a .mmd file
 * renders Mermaid in the webview with no host render round-trip (spec 253).
 */
import { test, expect, type Page } from "@playwright/test";

const PAGE_URL = "/cli-diagram-panel.html";

interface PostedMessage {
  type: string;
  requestId?: string;
  formatId?: string;
  source?: string;
  text?: string;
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
  test("opens preview-first and reveals the editable source on demand", async ({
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

    await expect(page.locator("img.cli-diagram-svg")).toBeVisible();
    const zoomSlot = page.locator('[data-slot="zoom"]');
    await expect(
      zoomSlot.getByRole("button", { name: "Zoom out", exact: true }),
    ).toBeVisible();
    await expect(
      zoomSlot.getByRole("button", { name: "Zoom in", exact: true }),
    ).toBeVisible();
    await expect(
      page
        .locator('[data-slot="fit"]')
        .getByRole("button", { name: "Fit diagram", exact: true }),
    ).toBeVisible();
    const readout = page.locator(".cli-diagram-zoom-readout");
    await expect(readout).toHaveText("100%");
    await zoomSlot
      .getByRole("button", { name: "Zoom in", exact: true })
      .click();
    await expect(readout).not.toHaveText("100%");
    await page
      .locator('[data-slot="fit"]')
      .getByRole("button", { name: "Fit diagram", exact: true })
      .click();
    await expect(readout).toHaveText("100%");
    await expect(page.locator(".cli-diagram-source-pane")).toBeHidden();
    await page.getByRole("button", { name: "Edit source" }).click();
    const toggle = page.locator('[data-slot="actions"] button');
    await expect(toggle).toContainText("Show preview only");
    await expect(toggle.locator(".ui-button-label")).toHaveText(
      "Show preview only",
    );
    const source = page.locator(".cli-diagram-source");
    await expect(source).toBeVisible();
    await expect(source).toHaveValue("a -> b");

    await source.fill("a -> b -> c");
    const changed = await nextMessage(page, "cliDiagramDocumentChanged");
    expect(changed.text).toBe("a -> b -> c");
    const rerender = await nextMessage(page, "cliDiagramRender");
    expect(rerender.source).toBe("a -> b -> c");
    await replyRendered(page, rerender, { ok: true, svg: "<svg/>" });
  });

  test("opens a .mmd file preview-first and edits source in place", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.goto(`${PAGE_URL}#mermaid`);

    // Inline SVG (not an <img>) so foreignObject labels are visible.
    const svg = page.locator(".cli-diagram-preview svg.cli-diagram-svg");
    await expect(svg).toBeVisible();
    await expect(svg).toContainText("Website Redesign");
    await expect(page.locator("img.cli-diagram-svg")).toHaveCount(0);
    await expect(page.locator(".cli-diagram-source-pane")).toBeHidden();

    // No host CLI render round-trip for Mermaid.
    const posted = await page.evaluate(
      () => (window as unknown as { __posted: PostedMessage[] }).__posted,
    );
    expect(posted.some((m) => m.type === "cliDiagramRender")).toBe(false);

    await page.getByRole("button", { name: "Edit source" }).click();
    const source = page.locator(".cli-diagram-source");
    await expect(source).toBeVisible();
    await expect(source).toHaveValue(
      "flowchart TD\n  A[Website Redesign] --> B[Launch]",
    );

    await source.fill("flowchart TD\n  A[Q1 Roadmap] --> B[Launch]");
    const changed = await nextMessage(page, "cliDiagramDocumentChanged");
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

    // Broken source shows the error card; fixing it recovers the preview.
    await source.fill("BROKEN");
    await expect(page.locator(".ui-inline-error-title")).toContainText(
      "Mermaid could not render this diagram",
    );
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
    await expect(page.locator(".ui-inline-progress")).toHaveCount(0);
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
    await expect(page.locator("img.cli-diagram-svg")).toBeVisible();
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
    const edit = page.getByRole("button", { name: "Edit source" });
    await expect(edit).toBeVisible();
    await expect(edit).toHaveClass(/ui-button-primary/);
    const style = await edit.evaluate((el) => {
      const s = getComputedStyle(el);
      return {
        bg: s.backgroundColor,
        fg: s.color,
        weight: Number(s.fontWeight),
        icon: Boolean(el.querySelector(".phosphor-icon")),
      };
    });
    expect(style.bg).toBe("rgb(21, 93, 255)");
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

  test("keeps a folded action reachable for a Mermaid file at a narrow width", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 260, height: 700 });
    await page.goto(`${PAGE_URL}#mermaid`);
    await expect(
      page.locator(".cli-diagram-preview svg.cli-diagram-svg"),
    ).toBeVisible();
    const trigger = page.locator(".ui-panel-shell-overflow .ui-menu-trigger");
    await expect(trigger).toBeVisible();
    await trigger.click();
    const zoomIn = page.locator(".ui-menu-floating .ui-menu-item", {
      hasText: "Zoom in",
    });
    await expect(zoomIn).toBeVisible();
    await zoomIn.first().click();
    await expect(page.locator(".cli-diagram-zoom-readout")).not.toHaveText(
      "100%",
    );
  });

  test("shows a render failure with Retry and keeps the error detail", async ({
    page,
  }) => {
    await openWithFailure(page, {
      code: "render-failed",
      message: "D2 could not render this diagram",
      reason: "line 2: bad edge",
      detail: "Error: line 2: bad edge",
      diagnostics: [],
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
    await page.getByRole("button", { name: "Retry" }).click();
    const retry = await nextMessage(page, "cliDiagramRender");
    expect(retry.recheck).toBeUndefined();
    await replyRendered(page, retry, {
      ok: true,
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40"/></svg>',
    });
    await expect(page.locator("img.cli-diagram-svg")).toBeVisible();
  });
});
