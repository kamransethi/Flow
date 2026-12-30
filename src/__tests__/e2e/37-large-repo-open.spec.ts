import { test, expect } from "@playwright/test";
import * as crypto from "crypto";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { launchVSCode, waitForEditor } from "./helpers/launch";

/**
 * Spec 172 A2.5: in a large workspace (1,000 notes, a few multi-MB
 * spreadsheets) a warm open shows the document within 8 s of launch, and
 * wikilinks are never drawn as broken while the graph loads.
 */

const NOTE_COUNT = 1000;
const WARM_OPEN_BUDGET_MS = 8000;

function generateWorkspace(dir: string): void {
  const notes = path.join(dir, "notes");
  fs.mkdirSync(notes, { recursive: true });
  for (let i = 0; i < NOTE_COUNT; i++) {
    const links = [1, 7, 31]
      .map((step) => `[[note-${(i + step) % NOTE_COUNT}]]`)
      .join(", ");
    fs.writeFileSync(
      path.join(notes, `note-${i}.md`),
      `# Note ${i}\n\nBody of note ${i}. See ${links}.\n`,
    );
  }
  const sheets = path.join(dir, "sheets");
  fs.mkdirSync(sheets, { recursive: true });
  for (let i = 0; i < 5; i++) {
    fs.writeFileSync(
      path.join(sheets, `big-${i}.xlsx`),
      crypto.randomBytes(3 * 1024 * 1024),
    );
  }
}

test.describe("Large repository open (spec 172)", () => {
  test("warm open renders within 8 s; wikilinks never red", async () => {
    test.setTimeout(240_000);
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "flow-e2e-large-"));
    const workspaceDir = path.join(root, "ws");
    const storageDir = path.join(root, "storage");
    fs.mkdirSync(workspaceDir);
    fs.mkdirSync(storageDir);
    generateWorkspace(workspaceDir);
    const options = {
      workspaceDir,
      env: { FLOW_STORAGE_ROOT_OVERRIDE: storageDir },
    };
    const note = "notes/note-0.md";

    try {
      // Cold: builds and persists the graph.
      const cold = await launchVSCode(note, {}, options);
      try {
        const frame = await waitForEditor(cold.window, 60_000);
        await expect(frame.locator(".ProseMirror")).toContainText(
          "Body of note 0",
        );
        // The cold graph build persists graph.json when it finishes.
        const graphJson = path.join(storageDir, "ws", "graph.json");
        await expect
          .poll(
            () => {
              try {
                const parsed = JSON.parse(fs.readFileSync(graphJson, "utf8"));
                return parsed?.meta?.documentCount ?? 0;
              } catch {
                return 0;
              }
            },
            { timeout: 60_000 },
          )
          .toBeGreaterThanOrEqual(NOTE_COUNT);
      } finally {
        await cold.teardown();
      }

      // Warm: the persisted graph exists; the document must not wait on it.
      const started = Date.now();
      const warm = await launchVSCode(
        note,
        {},
        { ...options, skipSettle: true },
      );
      try {
        const frame = await waitForEditor(warm.window, WARM_OPEN_BUDGET_MS);
        await expect(frame.locator(".ProseMirror")).toContainText(
          "Body of note 0",
          {
            timeout: Math.max(1, WARM_OPEN_BUDGET_MS - (Date.now() - started)),
          },
        );
        expect(Date.now() - started).toBeLessThan(WARM_OPEN_BUDGET_MS);
        await expect(frame.locator("[data-wikilink]").first()).toBeVisible();
        expect(await frame.locator(".wikilink-broken").count()).toBe(0);
      } finally {
        await warm.teardown();
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
