import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { launchVSCode } from "./helpers/launch";

/**
 * Spec 238: the Get started walkthrough renders its rewritten steps in VS
 * Code's Walkthrough UI. Set FLOW_CAPTURE_ACCEPTANCE to a folder to write one
 * screenshot per step for the spec's acceptance evidence.
 */

const STEPS = [
  {
    id: "open-a-note-in-flow",
    title: "Open a note in Flow",
    expected: [
      "Click any .md or .markdown file in the Explorer",
      "Flow → Open in text editor",
      "Word, PowerPoint, Excel spreadsheets and PDF",
    ],
  },
  {
    id: "write-with-the-toolbar-and-slash-menu",
    title: "Write with the toolbar and slash menu",
    expected: [
      "Tables, spreadsheets, task lists and tables of contents",
      "once AI is on",
      "Mermaid, drawings, BPMN, DMN and forms",
    ],
  },
  {
    id: "see-how-your-notes-connect",
    title: "See how your notes connect",
    expected: [
      "Flow → Open knowledge graph",
      "This note section (Open full graph) or its collapsed Workspace health section",
      "Needs attention",
      "Rebuild index",
    ],
  },
  {
    id: "turn-on-ai-your-way",
    title: "Turn on AI, your way",
    expected: [
      "Settings → AI (Beta)",
      "Local IDE agent",
      "Ollama-compatible endpoint",
      "Ask AI replaces the selected text in place",
      "Keep",
      "Revert",
    ],
  },
] as const;

async function walkthroughBody(window: Page): Promise<string> {
  for (const frame of window.frames()) {
    if (!frame.url().includes("fake.html")) continue;
    try {
      return await frame.evaluate(() => document.body.innerText);
    } catch {
      // Frame is navigating or disposing.
    }
  }
  return "";
}

test.describe("Get started walkthrough", () => {
  test("renders all four rewritten steps", async () => {
    const session = await launchVSCode("sample.md", {
      "flow.aiConnection": "disabled",
    });
    try {
      const { window } = session;
      await window.locator(".statusbar").click({ position: { x: 80, y: 10 } });
      await window.keyboard.press("ControlOrMeta+Shift+P");
      const input = window.locator(".quick-input-widget input");
      await expect(input).toBeVisible({ timeout: 15_000 });
      await input.fill(">Open Get started");
      await window
        .locator(".quick-input-list .monaco-list-row", {
          hasText: "Open Get started",
        })
        .first()
        .click();

      const outDir = process.env.FLOW_CAPTURE_ACCEPTANCE;
      if (outDir) fs.mkdirSync(outDir, { recursive: true });

      for (const step of STEPS) {
        const button = window
          .locator(".getting-started-step", { hasText: step.title })
          .first();
        await expect(button).toBeVisible({ timeout: 20_000 });
        await button.click();

        await expect
          .poll(() => walkthroughBody(window), { timeout: 15_000 })
          .toContain(step.expected[0]);
        const body = await walkthroughBody(window);
        expect(body).toContain(step.title);
        for (const snippet of step.expected) {
          expect(body).toContain(snippet);
        }
        expect(body).not.toContain("Link health");
        expect(body).not.toContain("You review every change before it lands");

        if (outDir) {
          await window
            .locator(".getting-started-media")
            .scrollIntoViewIfNeeded();
          await window.waitForTimeout(300);
          await window.screenshot({
            path: path.join(outDir, `${step.id}.png`),
          });
        }
      }
    } finally {
      await session.teardown("get-started-walkthrough");
    }
  });
});
