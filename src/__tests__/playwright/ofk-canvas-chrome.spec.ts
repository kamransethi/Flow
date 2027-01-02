/**
 * OpenFlowKit canvas injected Flow top bar: Saved/Unsaved/Saving/Save failed
 * status pill, Save disabled while in flight, and the ok/error result.
 */
import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { buildOpenflowCanvasChrome } from "../../editor/openflowCanvasChrome";

const ACCEPTANCE_DIR = path.resolve(
  "specs/281-diagram-save-treatment/acceptance/diagram-save-treatment",
);

function canvasHtml(): string {
  const parts = buildOpenflowCanvasChrome({
    nonce: "acceptance-nonce",
    title: "Architecture",
    theme: "light",
  });
  return `<!doctype html><html><head><style>${parts.css}</style>${parts.script}</head><body>${parts.markup}<div id="root" style="padding:80px 24px;font-family:Inter,sans-serif;color:#111">Canvas</div></body></html>`;
}

async function mount(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.addInitScript(() => {
    (window as unknown as { __posted: unknown[] }).__posted = [];
    (
      window as unknown as { acquireVsCodeApi: () => unknown }
    ).acquireVsCodeApi = () => ({
      postMessage: (message: unknown) => {
        (window as unknown as { __posted: unknown[] }).__posted.push(message);
      },
    });
  });
  await page.goto(
    `data:text/html;charset=utf-8,${encodeURIComponent(canvasHtml())}`,
  );
  await page.waitForSelector("#flow-ofk-topbar");
}

async function posted(page: Page): Promise<Array<Record<string, unknown>>> {
  return page.evaluate(
    () =>
      (window as unknown as { __posted: Array<Record<string, unknown>> })
        .__posted,
  );
}

async function postMessage(page: Page, data: unknown): Promise<void> {
  await page.evaluate((message) => {
    window.dispatchEvent(new MessageEvent("message", { data: message }));
  }, data);
}

test.describe("OpenFlowKit canvas top bar", () => {
  test("shows Saved/Unsaved/Saving/Save failed and disables Save while saving", async ({
    page,
  }) => {
    await mount(page);
    const chip = page.locator("#flow-ofk-dirty");
    const save = page.locator("#flow-ofk-save");
    await expect(chip).toHaveText("Saved");
    await expect(save).toBeEnabled();

    await page.evaluate(() => {
      (
        window as unknown as { __flowOfkSend: (m: unknown) => void }
      ).__flowOfkSend({ type: "OFK_CANVAS_CHANGED", text: '{"pages":[]}' });
    });
    await expect(chip).toHaveText("Unsaved");
    await save.click();
    await expect(chip).toHaveText("Saving\u2026");
    await expect(save).toBeDisabled();
    await expect
      .poll(async () =>
        (await posted(page)).some((m) => m.type === "OFK_CANVAS_SAVE"),
      )
      .toBe(true);

    await postMessage(page, { type: "OFK_CANVAS_SAVED", ok: true });
    await expect(chip).toHaveText("Saved");
    await expect(save).toBeEnabled();

    await page.evaluate(() => {
      (
        window as unknown as { __flowOfkSend: (m: unknown) => void }
      ).__flowOfkSend({ type: "OFK_CANVAS_CHANGED", text: '{"pages":[1]}' });
    });
    await expect(chip).toHaveText("Unsaved");
    await save.click();
    await postMessage(page, {
      type: "OFK_CANVAS_SAVED",
      ok: false,
      error: "disk full",
    });
    await expect(chip).toHaveText("Save failed");
    await expect(chip).toHaveAttribute("title", "disk full");
    await expect(save).toBeEnabled();
  });

  test("keeps Saved after a native save and after pagehide flush during topbar save", async ({
    page,
  }) => {
    await mount(page);
    const chip = page.locator("#flow-ofk-dirty");
    const save = page.locator("#flow-ofk-save");
    const send = (text: string) =>
      page.evaluate((value) => {
        (
          window as unknown as { __flowOfkSend: (m: unknown) => void }
        ).__flowOfkSend({ type: "OFK_CANVAS_CHANGED", text: value });
      }, text);

    await send('{"pages":[]}');
    await expect(chip).toHaveText("Unsaved");
    await postMessage(page, { type: "OFK_CANVAS_SAVED", ok: true });
    await expect(chip).toHaveText("Saved");

    await page.evaluate(() => {
      let flushed = false;
      window.addEventListener("pagehide", () => {
        if (flushed) return;
        flushed = true;
        (
          window as unknown as { __flowOfkSend: (m: unknown) => void }
        ).__flowOfkSend({
          type: "OFK_CANVAS_CHANGED",
          text: '{"flushed":true}',
        });
      });
    });
    await send('{"pages":[1]}');
    await expect(chip).toHaveText("Unsaved");
    await save.click();
    await expect
      .poll(async () =>
        (await posted(page)).some((m) => m.type === "OFK_CANVAS_SAVE"),
      )
      .toBe(true);
    await postMessage(page, { type: "OFK_CANVAS_SAVED", ok: true });
    await expect(chip).toHaveText("Saved");
  });

  test("captures the OpenFlowKit canvas save status screenshot when requested", async ({
    page,
  }) => {
    test.skip(
      process.env.FLOW_ACCEPTANCE_CAPTURE !== "1",
      "set FLOW_ACCEPTANCE_CAPTURE=1 to refresh harness screenshots",
    );
    await mount(page);
    await page.evaluate(() => {
      (
        window as unknown as { __flowOfkSend: (m: unknown) => void }
      ).__flowOfkSend({ type: "OFK_CANVAS_CHANGED", text: '{"pages":[]}' });
    });
    await expect(page.locator("#flow-ofk-dirty")).toHaveText("Unsaved");
    fs.mkdirSync(ACCEPTANCE_DIR, { recursive: true });
    await page.screenshot({
      path: path.join(ACCEPTANCE_DIR, "openflowkit-canvas-save-status.png"),
      animations: "disabled",
    });
  });
});
