import { test, expect, type Frame, type Page } from "@playwright/test";
import { launchVSCode, waitForEditor } from "./helpers/launch";

/**
 * E2E for the "Convert to Drawing" mermaid feature (spec 104).
 *
 * This drives the REAL end-to-end wiring in a live VS Code window — the parts
 * that only the extension host provides and lower test layers cannot reach:
 * the mermaid block's "Convert to Drawing" button, the confirmation dialog,
 * the separate drawing-panel webview that runs the real conversion, and the
 * panel → editor message round-trip that replaces the mermaid block with a
 * drawing block.
 *
 * The *content correctness* of the conversion (labels preserved, arrows bound
 * to shapes — the actual bug that was fixed in ExcalidrawApp via
 * convertToExcalidrawElements) is proven precisely and hermetically against
 * the real compiled panel bundle in the Playwright harness spec
 * `src/__tests__/playwright/mermaid-to-excalidraw.spec.ts`; per TESTING.md we
 * don't re-assert that here, we assert the wiring the harness can't.
 */

/** Find the webview frame that currently contains `selector`. */
async function findFrameWith(
  window: Page,
  selector: string,
  timeoutMs = 40_000,
): Promise<Frame> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const frame of window.frames()) {
      if (!frame.url().includes("vscode-webview")) continue;
      try {
        const has = await frame.evaluate(
          (sel) => !!document.querySelector(sel),
          selector,
        );
        if (has) return frame;
      } catch {
        // Frame detached mid-iteration — keep looking.
      }
    }
    await window.waitForTimeout(500);
  }
  throw new Error(`No webview frame with "${selector}" within ${timeoutMs}ms`);
}

test.describe("Mermaid — Convert to Drawing", () => {
  test("converts a mermaid flowchart into an editable drawing block", async () => {
    test.setTimeout(150_000);
    const session = await launchVSCode("architecture-mermaid.md");
    try {
      const editor = await waitForEditor(session.window);
      await expect(editor.locator(".tiptap.ProseMirror")).toBeVisible({
        timeout: 30_000,
      });

      const mermaidBlock = editor.locator(".mermaid-split-wrapper").first();
      await expect(mermaidBlock).toBeVisible({ timeout: 20_000 });

      // 1. Card toolbar → More actions → "Convert to drawing…" (the toolbar
      //    shows on hover; the menu is appended to the editor frame's body).
      await mermaidBlock.hover();
      await mermaidBlock.locator('[data-action="more"]').click();
      await editor.locator('.ui-menu [data-id="convert-to-drawing"]').click();

      // 2. Confirm the one-way-conversion dialog (rendered in the editor frame).
      const confirmBtn = editor.locator("#mermaid-convert-confirm-btn");
      await expect(confirmBtn).toBeVisible({ timeout: 10_000 });
      await confirmBtn.click();

      // 3. The drawing panel opens as its own webview and runs the real
      //    mermaid → excalidraw conversion.
      const panel = await findFrameWith(
        session.window,
        ".drawing-panel-root",
        40_000,
      );
      await panel
        .locator(".ui-panel-status-loading")
        .waitFor({ state: "detached", timeout: 60_000 })
        .catch(() => {
          // Conversion may finish before we observe the overlay.
        });
      // The conversion must NOT have fallen through to the error state.
      await expect(panel.locator(".ui-panel-status-error")).toHaveCount(0);
      // The Excalidraw canvas must have mounted with the converted scene.
      await panel
        .locator(".excalidraw")
        .first()
        .waitFor({ state: "visible", timeout: 30_000 });

      // 4. Apply the drawing back to the document.
      await panel.locator("[data-slot='actions'] .ui-button-primary").click();

      // 5. The panel closes and the mermaid block is replaced, in the live
      //    editor, by an editable drawing block — the end-to-end outcome.
      const drawingBlock = editor.locator(
        '.drawing-block-wrapper[data-format="drawing"]',
      );
      await expect(drawingBlock).toBeVisible({ timeout: 30_000 });
      // One Open editor, on the embed card's toolbar (no header Edit button).
      await expect(drawingBlock.locator('[data-action="open"]')).toHaveCount(1);
      await expect(editor.locator(".mermaid-split-wrapper")).toHaveCount(0);

      // The drawing must hold the converted scene inline. It previously
      // latched onto the Mermaid backup .mmd — the host's LINKED_FILE_CREATED
      // reply for that archive file was unaddressed, so this brand-new inline
      // block adopted it and deleted its own content, leaving an empty doc.
      await expect(drawingBlock).toHaveAttribute("data-mode", "inline");
      await expect(
        drawingBlock.locator(".linked-content-file-chip"),
      ).toBeHidden();
      await expect(
        drawingBlock.locator(".drawing-block-preview"),
      ).not.toContainText("Empty");
    } finally {
      await session.teardown("mermaid-convert-to-drawing");
    }
  });
});
