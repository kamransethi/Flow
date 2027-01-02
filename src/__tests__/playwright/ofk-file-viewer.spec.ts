/**
 * Shared text-diagram workbench `.ofk` file editor (spec 276): split preview
 * and source, view picker, readable problems, live sync and explicit Save.
 */
import { test, expect, type Page } from "@playwright/test";

const PAGE_URL = "/ofk-file-editor.html";

interface PostedMessage {
  type: string;
  requestId?: string;
  source?: string;
  view?: string | null;
  text?: string;
  expectedRevision?: string;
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
  if (message.requestId) {
    await page.evaluate((requestId) => {
      const posted = (window as unknown as { __posted: PostedMessage[] })
        .__posted;
      const index = posted.findIndex((m) => m.requestId === requestId);
      if (index >= 0) posted.splice(index, 1);
    }, message.requestId);
  }
  return message;
}

async function replyRendered(
  page: Page,
  request: PostedMessage,
  result: Record<string, unknown>,
): Promise<void> {
  await page.evaluate(
    ({ requestId, result }) => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "ofkRendered", requestId, result },
        }),
      );
    },
    { requestId: request.requestId ?? "", result },
  );
}

const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 60" width="120" height="60"><rect width="120" height="60" fill="#eef"/></svg>';

test.describe("OpenFlowKit file viewer @smoke", () => {
  test("opens split with views, problems, live sync and explicit Save", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.goto(PAGE_URL);
    const request = await nextMessage(page, "ofkRender");
    expect(request.source).toBe("a -> b");
    expect(request.view).toBeNull();
    await replyRendered(page, request, {
      svg: SVG,
      family: "flowchart",
      views: ["Main", "Alt"],
      view: "Main",
      problems: [
        {
          line: 2,
          col: 1,
          severity: "warning",
          code: "W101",
          message: "minor issue",
        },
      ],
    });

    await expect(page.locator(".cli-diagram-editor")).toBeVisible();
    await expect(page.locator(".cli-diagram-preview svg")).toBeVisible();
    await expect(page.locator(".cli-diagram-source-pane")).toBeVisible();
    await expect(page.locator(".cli-diagram-source")).toHaveValue("a -> b");
    await expect(page.locator(".ui-panel-shell-name")).toHaveText(
      "OpenFlowKit",
    );
    await expect(page.locator(".ui-panel-shell-file")).toHaveText(
      "flow-diagram.ofk",
    );
    const picker = page.locator("select.ofk-view-picker");
    await expect(picker).toBeVisible();
    await expect(picker.locator("option")).toHaveCount(2);
    await expect(picker).toHaveValue("Main");
    await expect(
      page.locator(".ofk-problems[aria-label='Diagram problems'] li"),
    ).toHaveText("Line 2: minor issue");

    const source = page.locator(".cli-diagram-source");
    await page.getByRole("button", { name: "Hide source" }).click();
    await expect(page.locator(".cli-diagram-source-pane")).toBeHidden();
    await page.locator(".ofk-problem-jump").click();
    await expect(page.locator(".cli-diagram-source-pane")).toBeVisible();
    const selected = await source.evaluate((el: HTMLTextAreaElement) => ({
      start: el.selectionStart,
      end: el.selectionEnd,
      value: el.value,
    }));
    expect(selected.value.slice(selected.start, selected.end)).toBe("a -> b");

    await picker.selectOption("Alt");
    const altRequest = await nextMessage(page, "ofkRender");
    expect(altRequest.view).toBe("Alt");
    await replyRendered(page, altRequest, {
      svg: SVG,
      family: "flowchart",
      views: ["Main", "Alt"],
      view: "Alt",
      problems: [],
    });
    await expect(page.locator(".cli-diagram-preview svg")).toBeVisible();

    await source.fill("x -> y");
    const changed = await nextMessage(page, "textDiagramChanged");
    expect(changed.text).toBe("x -> y");
    const rerender = await nextMessage(page, "ofkRender");
    expect(rerender.source).toBe("x -> y");
    await replyRendered(page, rerender, {
      svg: SVG,
      family: "flowchart",
      views: [],
      view: null,
      problems: [],
    });

    await page.getByRole("button", { name: "Save", exact: true }).click();
    const saved = await nextMessage(page, "textDiagramSave");
    expect(saved.text).toBe("x -> y");
    await page.evaluate(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: "textDiagramSaved",
            ok: true,
            savedText: "x -> y",
            revision: "rev-2",
          },
        }),
      );
    });
    await expect(page.locator(".text-workbench-status")).toHaveText("Saved");

    await page.evaluate(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: "textDiagramDocumentUpdate",
            text: "from git",
            revision: "rev-3",
          },
        }),
      );
    });
    await expect(source).toHaveValue("from git");
  });

  test("shows an InlineError with Retry and recovers on the next render", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.goto(PAGE_URL);
    const request = await nextMessage(page, "ofkRender");
    await replyRendered(page, request, {
      svg: null,
      family: "",
      views: [],
      view: null,
      problems: [],
      unavailable: "engine missing",
    });
    const error = page.locator(".ui-inline-error");
    await expect(error.locator(".ui-inline-error-title")).toHaveText(
      "OpenFlowKit could not render this diagram",
    );
    await expect(error.locator(".ui-inline-error-reason")).toContainText(
      "engine missing",
    );
    const retry = error.getByRole("button", { name: "Retry" });
    await expect(retry).toBeVisible();
    await retry.click();
    const again = await nextMessage(page, "ofkRender");
    await replyRendered(page, again, {
      svg: SVG,
      family: "flowchart",
      views: [],
      view: null,
      problems: [],
    });
    await expect(page.locator(".cli-diagram-preview svg")).toBeVisible();
  });
});
