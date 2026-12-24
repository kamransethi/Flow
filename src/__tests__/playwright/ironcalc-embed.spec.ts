/**
 * Embedded live IronCalc grid — Playwright UX Tests
 *
 * The embedded grid (mounted inline inside a spreadsheet block in the
 * markdown editor, via `mountIronCalcEmbed`) previously had zero
 * browser-level coverage — every existing spreadsheet test exercised the
 * standalone full-screen panel instead. That gap is exactly how these
 * regressions shipped unnoticed:
 *   - the embed used to autosave on an idle timer at all, which users never
 *     asked for and could not disable — editing this file must NEVER write
 *     to disk except through an explicit flush (wired to the document's own
 *     Cmd+S / Save command in production, see spreadsheetRenderer.ts's
 *     flushLiveGrids());
 *   - the underlying save path threw on any file that already existed
 *     (fixed in xlsxHost.ts's saveModelToXlsxOverwriting — see
 *     xlsxHost.test.ts for the host-side regression coverage of that fix).
 *
 * These tests drive the *actual* production module with a real click +
 * keystrokes into IronCalc's canvas grid, the same way a user edits a
 * spreadsheet block in place, and assert that typing alone never persists
 * anything, and that an explicit flush captures the dirty model for the
 * container's acknowledged save coordinator.
 */

import { test, expect, Page } from "@playwright/test";
import { Model } from "@ironcalc/nodejs";

const EMBED_PAGE = "/ironcalc-embed.html";
const READY_SELECTOR = "#embed-root button";
const READY_TIMEOUT = 20_000;
// Long enough to prove a save never happens on its own — comfortably past
// the 1200ms dirty-detection poll interval, with margin for CI load.
const NO_AUTOSAVE_WAIT_MS = 6_000;

function emptyWorkbookBase64(): string {
  const model = new Model("Embed", "en", "UTC", "en");
  model.evaluate();
  return Buffer.from(model.toBytes()).toString("base64");
}

async function gotoEmbed(page: Page): Promise<void> {
  await page.addInitScript(() => {
    (window as any).FLOW_WASM_URI = "ironcalc_bg.wasm";
  });
  await page.goto(EMBED_PAGE);
  await page.waitForFunction(() => !!(window as any).embedHarness);
}

async function mountEmbed(page: Page, icBase64: string): Promise<void> {
  await page.evaluate(
    (b64) => (window as any).embedHarness.mount(b64),
    icBase64,
  );
  await page.waitForSelector(READY_SELECTOR, { timeout: READY_TIMEOUT });
}

async function getStatuses(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as any).embedHarness.getStatuses());
}

async function getSaves(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as any).embedHarness.getSaves());
}

async function flush(page: Page): Promise<void> {
  await page.evaluate(() => (window as any).embedHarness.flush());
}

/** Type into the grid the way a user does: click a cell, type, press Enter. */
async function typeIntoGrid(page: Page, text: string): Promise<void> {
  const canvas = page.locator("#embed-root canvas").first();
  await canvas.click({ position: { x: 200, y: 90 } });
  await page.keyboard.type(text);
  await page.keyboard.press("Enter");
}

/** Scans a generous cell range for a value, since the exact click target
 * cell depends on canvas layout rather than a known row/column. */
function workbookContainsValue(icBase64: string, value: string): boolean {
  const model = Model.fromBytes(
    new Uint8Array(Buffer.from(icBase64, "base64")),
    "en",
  );
  for (let row = 1; row <= 30; row++) {
    for (let col = 1; col <= 15; col++) {
      if (model.getCellContent(0, row, col) === value) return true;
    }
  }
  return false;
}

test.describe("Embedded IronCalc grid — explicit-save-only", () => {
  test("mounts the live grid @smoke", async ({ page }) => {
    await gotoEmbed(page);
    await mountEmbed(page, emptyWorkbookBase64());

    await expect(page.locator(READY_SELECTOR).first()).toBeVisible();
    await expect(page.locator("#embed-root canvas").first()).toBeVisible();
  });

  test("typing alone never saves — only an explicit flush persists it @smoke", async ({
    page,
  }) => {
    // Regression guard: the embed must never write its sidecar .xlsx on a
    // background timer. Only the document's own explicit save (modelled
    // here by calling flush() directly) is allowed to trigger onSave.
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await gotoEmbed(page);
    await mountEmbed(page, emptyWorkbookBase64());

    await typeIntoGrid(page, "HelloEmbed");

    // The dirty badge may light up on its own (a poll only tracks that,
    // never writes) — but no save must ever appear without a flush.
    await page.waitForTimeout(NO_AUTOSAVE_WAIT_MS);
    expect(await getSaves(page)).toHaveLength(0);
    expect(await getStatuses(page)).not.toContain("saving");
    expect(await getStatuses(page)).not.toContain("saved");

    await flush(page);

    await expect
      .poll(() => getStatuses(page))
      .toEqual(expect.arrayContaining(["dirty"]));
    expect(await getStatuses(page)).not.toContain("saved");

    const saves = await getSaves(page);
    expect(saves.length).toBe(1);
    expect(workbookContainsValue(saves[0], "HelloEmbed")).toBe(true);

    expect(errors).toHaveLength(0);
  });

  test("two separate edit-and-flush cycles both persist their edits", async ({
    page,
  }) => {
    // Regression guard: the "file already exists" bug the user hit broke
    // every save after the first one across all three save entry points.
    // A second explicit flush must succeed exactly like the first.
    await gotoEmbed(page);
    await mountEmbed(page, emptyWorkbookBase64());

    await typeIntoGrid(page, "First");
    await flush(page);
    await expect.poll(() => getSaves(page)).toHaveLength(1);

    await typeIntoGrid(page, "Second");
    await flush(page);
    await expect.poll(() => getSaves(page)).toHaveLength(2);

    const saves = await getSaves(page);
    expect(workbookContainsValue(saves[1], "Second")).toBe(true);
  });

  test("flush() with no pending edit is a no-op", async ({ page }) => {
    await gotoEmbed(page);
    await mountEmbed(page, emptyWorkbookBase64());

    await flush(page);

    expect(await getSaves(page)).toHaveLength(0);
    expect(await getStatuses(page)).toHaveLength(0);
  });

  test("destroy() flushes a pending edit instead of discarding it", async ({
    page,
  }) => {
    // Regression guard for silent data loss on teardown (the class of bug
    // the user hit with the full-panel Save "doing nothing"): editing and
    // immediately disposing the block must not drop the edit, even though
    // no explicit flush was called first.
    await gotoEmbed(page);
    await mountEmbed(page, emptyWorkbookBase64());

    const canvas = page.locator("#embed-root canvas").first();
    await canvas.click({ position: { x: 200, y: 90 } });
    await page.keyboard.type("FlushOnDestroy");
    await page.keyboard.press("Enter");

    // Tear down immediately — no flush(), no wait for the dirty poll.
    await page.evaluate(() => (window as any).embedHarness.destroy());

    const saves = await getSaves(page);
    expect(saves.length).toBeGreaterThanOrEqual(1);
    expect(
      workbookContainsValue(saves[saves.length - 1], "FlushOnDestroy"),
    ).toBe(true);
  });

  test("destroy() without any edit does not spuriously save", async ({
    page,
  }) => {
    // Regression guard: flushSendQueue()'s resting value is a stable
    // non-empty frame, not an empty array (see ironCalcEmbed.tsx's file
    // header comment). A naive `.length > 0` check treats that resting
    // frame as "always dirty", so every teardown — even one with zero user
    // edits — would fire an unconditional, needless write and a "saved"
    // status. Mounting and destroying with no interaction in between must
    // produce no save at all.
    await gotoEmbed(page);
    await mountEmbed(page, emptyWorkbookBase64());

    await page.evaluate(() => (window as any).embedHarness.destroy());

    const saves = await getSaves(page);
    const statuses = await getStatuses(page);
    expect(saves).toHaveLength(0);
    expect(statuses).toHaveLength(0);
  });
});
