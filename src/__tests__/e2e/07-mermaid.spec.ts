import { test, expect } from "@playwright/test";
import { launchVSCode, waitForEditor } from "./helpers/launch";
import { startRecordPhase, recordStep, RECORD } from "./helpers/record";

test.describe("Mermaid Charts", () => {
  test("mermaid diagram in sample.md renders as SVG", async () => {
    const session = await launchVSCode();
    try {
      const frame = await waitForEditor(session.window);
      const editor = frame.locator(".tiptap.ProseMirror");
      await expect(editor).toBeVisible({ timeout: 30000 });

      const mermaidBlock = editor.locator(".mermaid-split-wrapper").first();
      await expect(mermaidBlock).toBeVisible({ timeout: 10000 });
      const renderBlock = mermaidBlock.locator(".mermaid-render-block");
      await expect(renderBlock).toBeVisible();

      // The card should hug the diagram (fit-content) and sit at the left
      // margin — not stretch full-width with the diagram floating centered.
      // The first sample diagram is a small `flowchart LR`, reliably narrower
      // than the editor.
      const svg = renderBlock.locator("svg").first();
      await expect(svg).toBeVisible({ timeout: 10000 });
      const wrapperBox = await mermaidBlock.boundingBox();
      const svgBox = await svg.boundingBox();
      const editorBox = await editor.boundingBox();
      expect(wrapperBox).not.toBeNull();
      expect(svgBox).not.toBeNull();
      expect(editorBox).not.toBeNull();
      if (wrapperBox && svgBox && editorBox) {
        // Hug: the card is only a little wider than the diagram itself.
        expect(wrapperBox.width - svgBox.width).toBeLessThan(120);
        // Left-aligned: the leftover space is on the right, not split evenly
        // like a centered card would be. Only measurable when the diagram
        // leaves spare width — how wide it is relative to the editor depends
        // on the test machine's window size, so a diagram that fills the
        // editor is not a failure.
        const leftGap = wrapperBox.x - editorBox.x;
        const rightGap =
          editorBox.x + editorBox.width - (wrapperBox.x + wrapperBox.width);
        if (wrapperBox.width < editorBox.width * 0.8) {
          expect(rightGap).toBeGreaterThan(leftGap);
        } else {
          expect(rightGap).toBeGreaterThanOrEqual(leftGap);
        }
      }

      if (RECORD) {
        startRecordPhase("07-mermaid");
        await mermaidBlock.scrollIntoViewIfNeeded();
        await recordStep(800);
        await mermaidBlock.dblclick();
        await recordStep(1000);
        const codeEditor = frame
          .locator(".cm-editor, .mermaid-source-editor")
          .first();
        await expect(codeEditor)
          .toBeVisible({ timeout: 5000 })
          .catch(() => {});
        await recordStep(1000);
        await session.window.keyboard.press("Escape");
        await recordStep(500);
      }
    } finally {
      await session.teardown("mermaid");
    }
  });

  // The production bundle loads Mermaid as a global (dist/mermaid.min.js);
  // the Playwright harness bundles it, so only this layer catches a config
  // that lands on a second Mermaid copy (2026-11: white nodes, black arrows
  // in Flow dark, whatever the colour scheme).
  test("Flow dark with the flow scheme renders Flow-token colours", async () => {
    const session = await launchVSCode("sample.md", {
      "flow.theme": "dark",
      "flow.mermaidColorScheme": "flow",
    });
    try {
      const frame = await waitForEditor(session.window);
      const svg = frame
        .locator(".tiptap.ProseMirror .mermaid-split-wrapper")
        .first()
        .locator(".mermaid-render-block svg")
        .first();
      await expect(svg).toBeVisible({ timeout: 30000 });
      const colours = await svg.evaluate((el) => {
        const probe = document.createElement("div");
        document.body.appendChild(probe);
        const resolve = (token: string) => {
          probe.style.color = `var(${token})`;
          return getComputedStyle(probe).color;
        };
        const node = el.querySelector(".node rect, .node polygon");
        const edge = el.querySelector(".flowchart-link");
        const result = {
          nodeFill: node ? getComputedStyle(node).fill : "",
          edgeStroke: edge ? getComputedStyle(edge).stroke : "",
          surface: resolve("--color-bg-raised"),
          muted: resolve("--color-fg-muted"),
        };
        probe.remove();
        return result;
      });
      expect(colours.nodeFill).toBe(colours.surface);
      expect(colours.edgeStroke).toBe(colours.muted);
    } finally {
      await session.teardown("mermaid-flow-dark");
    }
  });

  test("Evening renders Mermaid with the light paper tokens", async () => {
    const session = await launchVSCode("sample.md", {
      "flow.theme": "evening",
      "flow.mermaidColorScheme": "flow",
    });
    try {
      const frame = await waitForEditor(session.window);
      const svg = frame
        .locator(".tiptap.ProseMirror .mermaid-split-wrapper")
        .first()
        .locator(".mermaid-render-block svg")
        .first();
      await expect(svg).toBeVisible({ timeout: 30000 });
      const colours = await svg.evaluate((el) => {
        const paper = el.closest(".editor-paper") ?? document.body;
        const probe = document.createElement("span");
        paper.appendChild(probe);
        const resolve = (token: string) => {
          probe.style.color = `var(${token})`;
          return getComputedStyle(probe).color;
        };
        const node = el.querySelector(".node rect, .node polygon");
        const edge = el.querySelector(".flowchart-link");
        const paperSurface = resolve("--color-bg-raised");
        const paperMuted = resolve("--color-fg-muted");
        probe.remove();
        const chromeProbe = document.createElement("span");
        chromeProbe.style.color = "var(--color-bg-raised)";
        document.body.appendChild(chromeProbe);
        const chromeSurface = getComputedStyle(chromeProbe).color;
        chromeProbe.remove();
        return {
          nodeFill: node ? getComputedStyle(node).fill : "",
          edgeStroke: edge ? getComputedStyle(edge).stroke : "",
          paperSurface,
          paperMuted,
          chromeSurface,
          paperTheme: paper.getAttribute("data-theme"),
        };
      });
      expect(colours.paperTheme).toBe("light");
      expect(colours.nodeFill).toBe(colours.paperSurface);
      expect(colours.edgeStroke).toBe(colours.paperMuted);
      expect(colours.nodeFill).not.toBe(colours.chromeSurface);
    } finally {
      await session.teardown("mermaid-flow-evening");
    }
  });
});
