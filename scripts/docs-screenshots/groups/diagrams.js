// Mermaid and OpenFlowKit cards, the diagram viewer tab and the .ofk editor.
const act = (wrap, a) => `${wrap} [data-action="${a}"]`;

exports.run = async (L) => {
  const { fbox, groupAt } = L;
  const s = await L.launch("diagrams.md", {}, { minimal: true }) // no Explorer or Properties: cards get the full width;
  const { win } = s;
  try {
    const quickOpen = async (file) => {
      await win.keyboard.press("Meta+p");
      await win.waitForTimeout(500);
      await win.keyboard.type(file);
      await win.waitForTimeout(700);
      await win.keyboard.press("Enter");
      await win.waitForTimeout(3000);
    };
    const hoverCard = async (f, wrap) => {
      await f.locator(wrap).first().scrollIntoViewIfNeeded();
      await f.locator(`${wrap} .ui-embed-card-body svg`).first().waitFor({ timeout: 30000 });
      await f.waitForFunction(
        (sel) => (document.querySelector(sel)?.getBoundingClientRect().height ?? 0) > 60,
        `${wrap} .ui-embed-card-body`,
        { timeout: 30000 },
      );
      await win.waitForTimeout(1000);
      await f.locator(wrap).first().scrollIntoViewIfNeeded();
      await f.locator(wrap).first().hover();
      // The card toolbar fades and slides in; measure its buttons only once they stop moving.
      await f.waitForFunction(
        (sel) => {
          const b = document.querySelector(sel);
          if (!b || getComputedStyle(b).opacity !== "1") return false;
          const x = b.getBoundingClientRect().x;
          const prev = window.__flowDocsLastX;
          window.__flowDocsLastX = x;
          return prev === x;
        },
        `${wrap} [data-action="more"]`,
        { timeout: 10000, polling: 250 },
      );
      return L.box(f, wrap);
    };

    let f = await L.editorFrame(win);
    await win.waitForTimeout(2000);

    await L.safe("ofk-diagram", async () => {
      const W = ".ofk-split-wrapper";
      const card = await hoverCard(f, W);
      const open = await L.box(f, act(W, "open"));
      const copy = await L.box(f, act(W, "copy"));
      const exp = await L.box(f, act(W, "export"));
      const more = await L.box(f, act(W, "more"));
      await L.shot(win, "ofk-diagram-clean", L.union([card], 12));
      await L.annotate(win, [
        { rect: await L.box(f, `${W} .ui-embed-card-body`), text: "Rendered from the ofk text block", side: "bottom" },
        { rect: open, text: "Open diagram: full-size viewer tab", side: "top", pad: 1 },
        { rect: L.union([copy, exp], 2), text: "Copy the source, or copy and save it as SVG", side: "top", pad: 1 },
        { rect: more, text: "More: Edit inline, Convert to drawing, Open in text editor", side: "top", pad: 1 },
      ]);
      await L.shot(win, "ofk-diagram", L.union([card], 12));
    });

    await L.safe("diagram-viewer", async () => {
      const W = ".mermaid-split-wrapper";
      await hoverCard(f, W);
      await f.locator(`${W} .ui-embed-card-body svg`).first().dblclick();
      await win.waitForTimeout(3500);
      const SC = ".diagram-viewer-viewport";
      for (const fr of win.frames()) {
        const vp = fr.locator(SC);
        if (await vp.isVisible().catch(() => false)) {
          await vp.click({ position: { x: 20, y: 20 } });
          await win.keyboard.press("0");
          await win.waitForTimeout(1200);
          break;
        }
      }
      const vp = await fbox(win, SC);
            const zin = await fbox(win, 'button[aria-label="Zoom in"]', SC);
      const readout = await fbox(win, ".diagram-viewer-readout", SC);
      const fit = await fbox(win, 'button[aria-label="Fit to window"]', SC);
      const map = await fbox(win, ".diagram-viewer-minimap", SC);
      await L.shot(win, "diagram-viewer-clean", await groupAt(win, vp));
      await L.annotate(win, [
        { rect: zin, text: "Zoom in or out, or Ctrl/Cmd and the mouse wheel", side: "top", pad: 1 },
        { rect: readout, text: "Zoom presets: Fit, 50% to 400%", side: "top", pad: 1 },
        { rect: fit, text: "Fit the whole diagram in the tab", side: "top", pad: 1 },
        { rect: vp, text: "Drag or use the arrow keys to pan", side: "left" },
        { rect: map, text: "Minimap: click or drag to move", side: "right" },
      ]);
      await L.shot(win, "diagram-viewer", await groupAt(win, vp));
    });

    await L.safe("ofk-file", async () => {
      await win.keyboard.press("Meta+k");
      await win.keyboard.press("Meta+w");
      await win.waitForTimeout(800);
      await quickOpen("system.ofk");
      const SC = ".ofk-file-editor";
      await win.waitForTimeout(4000);
      const src = await fbox(win, ".ofk-file-source", SC);
      const prev = await fbox(win, ".ofk-file-preview svg", SC);
      const pick = await fbox(win, ".ofk-view-picker", SC);
      await L.annotate(win, [
        { rect: src, text: "The diagram source, saved as the .ofk file", side: "left" },
        { rect: pick, text: "Pick which view of the model to show", side: "right" },
        { rect: prev, text: "Live preview as you type", side: "right" },
      ]);
      await L.shot(win, "ofk-file", await groupAt(win, src));
    });

    await L.safe("mermaid-diagram", async () => {
      await win.keyboard.press("Meta+k");
      await win.keyboard.press("Meta+w");
      await win.waitForTimeout(800);
      await quickOpen("note-management.md");
      f = await L.editorFrame(win);
      await win.waitForTimeout(1500);
      const W = ".mermaid-split-wrapper";
      const card = await hoverCard(f, W);
      await L.annotate(win, [
        { rect: await L.box(f, `${W} .ui-embed-card-body`), text: "A Mermaid chart renders live in the page", side: "bottom" },
        { rect: await L.box(f, act(W, "open")), text: "Open diagram: full size, with zoom and pan", side: "top", pad: 1 },
        { rect: await L.box(f, act(W, "more")), text: "More: Edit inline, convert, open in text editor", side: "top", pad: 1 },
      ]);
      await L.shot(win, "mermaid-diagram", L.union([card], 12));
    });
  } finally {
    await s.app.close();
  }
};
