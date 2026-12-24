// Editor overview, toolbar, quick insert, tables.
exports.run = async (L) => {
  const s = await L.launch("note-management.md", {}, { w: 980, h: 700 });
  const { win } = s;
  try {
    const f = await L.editorFrame(win);
    await win.waitForTimeout(2500);

    // 1. Overview
    const explorer = await L.wbox(win, win.getByText("glossary.md").first());
    const para = await L.box(f, ".ProseMirror h1");
    const tabs = await L.box(f, "text=Outline");
    const status = await L.wbox(win, win.locator('.statusbar-item[aria-label*="**Graph**"]').first());
    await L.annotate(win, [
      {
        rect: explorer,
        text: "Your Markdown files, in the normal VS Code Explorer",
        pos: { x: 62, y: 300 },
      },
      {
        rect: para,
        text: "Write directly in the rendered page",
        pos: { x: 640, y: 548 },
      },
      {
        rect: { x: tabs.x - 8, y: tabs.y - 8, width: 306, height: 240 },
        text: "Properties: outline, links and checks for this note",
        pos: { x: 1120, y: 440 },
      },
      {
        rect: status,
        text: "Index status and broken links; click to review them",
        pos: { x: 90, y: 730 },
      },
    ]);
    await L.shot(win, "editor-overview");
    await L.clearAnnotations(win);
  } finally {
    await s.app.close();
  }
};
