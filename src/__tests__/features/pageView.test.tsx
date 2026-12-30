/**
 * @jest-environment jsdom
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import {
  PageViewExtension,
  computePageViewLayout,
} from "../../webview/features/pageView";
import { pageViewPluginKey } from "../../webview/core/pageViewPlugin";
import { featureRegistry } from "../../webview/core/featureRegistry";
import {
  emitExtensionEvent,
  onExtensionEvent,
} from "../../webview/core/extensionEventBus";
import { isPageViewEnabled, isPageViewYaml } from "../../shared/pageView";
import {
  deleteFrontmatterField,
  editFrontmatterField,
} from "../../shared/frontmatterUtils";
import "../../webview/core/appCommands";
import { runEditorCommand } from "../../webview/core/editorCommands";
import {
  applyFrontmatterPropertyChange,
  createFrontmatterService,
} from "../../webview/core/frontmatterService";

let editor: Editor;
let cleanups: Array<() => void> = [];

function initEditor(content: string): void {
  const surface = document.createElement("div");
  surface.className = "markdown-editor";
  document.body.appendChild(surface);
  editor = new Editor({
    element: surface,
    extensions: [StarterKit, PageViewExtension],
    content,
  });
  cleanups = featureRegistry.initAll(editor, {
    vscode: { postMessage: jest.fn() },
    setState: jest.fn(),
    getEditor: () => editor,
    immediateUpdate: jest.fn(),
    tocPaneOptions: {
      mount: document.createElement("div"),
      onNavigate: jest.fn(),
    },
  });
}

const labels = () =>
  Array.from(document.querySelectorAll(".page-view-page-label")).map(
    (el) => el.textContent,
  );

afterEach(() => {
  for (const fn of cleanups) fn();
  cleanups = [];
  editor?.destroy();
  document.body.innerHTML = "";
});

describe("page view default-on switch", () => {
  it("is on by default and only explicit false opts out", () => {
    // Hand-test regression: README has no frontmatter and must open paginated.
    expect(isPageViewYaml(null)).toBe(true);
    expect(isPageViewYaml("")).toBe(true);
    expect(isPageViewYaml("title: Example")).toBe(true);
    expect(isPageViewEnabled({})).toBe(true);
    expect(isPageViewEnabled(null)).toBe(true);
    expect(isPageViewYaml("page-view: true")).toBe(true);
    expect(isPageViewYaml("page-view: 'true'")).toBe(true);
    expect(isPageViewEnabled({ "page-view": true })).toBe(true);
    expect(isPageViewYaml("page-view: false")).toBe(false);
    expect(isPageViewYaml("title: Example\npage-view: false")).toBe(false);
    expect(isPageViewEnabled({ "page-view": false })).toBe(false);
    expect(isPageViewEnabled({ "page-view": "false" })).toBe(false);
  });
});

describe("computePageViewLayout", () => {
  const p = { isPageBreak: false };
  const brk = { isPageBreak: true };

  it("keeps a break-free document on one page", () => {
    const layout = computePageViewLayout([p, p, p]);
    expect(layout.pageCount).toBe(1);
    expect(layout.nodeKind).toEqual(["content", "content", "content"]);
  });

  it("two breaks make three pages", () => {
    const layout = computePageViewLayout([p, brk, p, brk, p]);
    expect(layout.pageCount).toBe(3);
    expect(layout.nodePage).toEqual([0, 1, 1, 2, 2]);
    expect(layout.pageFirstNode).toEqual([0, 2, 4]);
    expect(layout.pageLastNode).toEqual([0, 2, 4]);
  });

  it("ignores a leading break (no page 0)", () => {
    const layout = computePageViewLayout([brk, p, p]);
    expect(layout.pageCount).toBe(1);
    expect(layout.nodeKind[0]).toBe("leading-break");
    expect(layout.nodePage).toEqual([0, 0, 0]);
    expect(layout.pageFirstNode).toEqual([1]);
  });

  it("consecutive and trailing breaks keep empty authored pages", () => {
    const layout = computePageViewLayout([p, brk, brk, p, brk]);
    expect(layout.pageCount).toBe(4);
    expect(layout.pageFirstNode).toEqual([0, -1, 3, -1]);
    expect(layout.pageLastNode).toEqual([0, -1, 3, -1]);
  });

  it("treats consecutive leading breaks and leading blank lines as leading", () => {
    expect(computePageViewLayout([brk, brk, p]).nodeKind).toEqual([
      "leading-break",
      "leading-break",
      "content",
    ]);
    const layout = computePageViewLayout([
      { isPageBreak: false, isBlankLine: true },
      brk,
      p,
    ]);
    expect(layout.pageCount).toBe(1);
    expect(layout.nodeKind).toEqual(["content", "leading-break", "content"]);
  });

  it("does not paginate a long break-free document", () => {
    const heavy = { isPageBreak: false, weight: 20 };
    const layout = computePageViewLayout([heavy, heavy, heavy, heavy, heavy]);
    // No `\newpage` token: one unnumbered page regardless of weight.
    expect(layout.pageCount).toBe(1);
    expect(layout.nodePage).toEqual([0, 0, 0, 0, 0]);
    expect(layout.pageFirstNode).toEqual([0]);
    expect(layout.pageLastNode).toEqual([4]);
  });

  it("does not orphan a heading near the bottom without an authored break", () => {
    const layout = computePageViewLayout([
      { isPageBreak: false, weight: 40 },
      { isPageBreak: false, weight: 4, isHeading: true },
      { isPageBreak: false, weight: 10 },
    ]);
    expect(layout.pageCount).toBe(1);
    expect(layout.nodePage).toEqual([0, 0, 0]);
  });

  it("authored breaks still force a page and reset the budget", () => {
    const heavy = { isPageBreak: false, weight: 40 };
    const layout = computePageViewLayout([heavy, brk, heavy, heavy]);
    expect(layout.pageCount).toBe(3);
    expect(layout.nodePage).toEqual([0, 1, 1, 2]);
  });

  it("one oversized block stays on a single tall page without an authored break", () => {
    const layout = computePageViewLayout([
      { isPageBreak: false, weight: 200 },
      p,
    ]);
    expect(layout.pageCount).toBe(1);
    expect(layout.nodePage).toEqual([0, 0]);
  });
});

describe("page view feature", () => {
  it("stacks pages with labels and breaks by default; explicit false opts out", () => {
    initEditor(
      "<p>one</p><p>\\newpage</p><p>two</p><p>\\newpage</p><p>three</p>",
    );
    // No frontmatter at all (the README case): paginated on open.
    expect(document.body.classList.contains("page-view-active")).toBe(true);
    expect(labels()).toEqual(["Page 1", "Page 2", "Page 3"]);
    expect(
      Array.from(
        document.querySelectorAll(
          ".page-view-page-footer .page-view-page-label",
        ),
      ).map((el) => el.textContent),
    ).toEqual(["Page 1", "Page 2", "Page 3"]);
    expect(document.querySelectorAll(".page-view-break")).toHaveLength(2);
    expect(document.querySelectorAll(".page-view-page-start")).toHaveLength(3);
    expect(document.querySelectorAll(".page-view-page-footer")).toHaveLength(3);
    expect(document.querySelectorAll(".page-view-first-page")).toHaveLength(1);
    expect(
      document
        .querySelector(".page-view-page-start")
        ?.classList.contains("page-view-first-page"),
    ).toBe(true);
    expect(document.querySelectorAll(".page-view-empty-page")).toHaveLength(0);

    emitExtensionEvent("frontmatterChanged", { yaml: "page-view: false" });
    expect(document.body.classList.contains("page-view-active")).toBe(false);
    expect(labels()).toEqual([]);

    emitExtensionEvent("frontmatterChanged", { yaml: null });
    expect(document.body.classList.contains("page-view-active")).toBe(true);
    expect(labels()).toEqual(["Page 1", "Page 2", "Page 3"]);
  });

  it("reasserts decorations after the plugin state is reset (history restore)", () => {
    initEditor("<p>one</p><p>\\newpage</p><p>two</p>");
    expect(labels()).toEqual(["Page 1", "Page 2"]);
    // Simulate EditorState replacement resetting the plugin to inactive:
    // the transaction listener reasserts page view immediately.
    editor.view.dispatch(
      editor.state.tr.setMeta(pageViewPluginKey, { active: false }),
    );
    expect(labels()).toEqual(["Page 1", "Page 2"]);
    expect(document.body.classList.contains("page-view-active")).toBe(true);
  });

  it("keeps a long break-free document as one unnumbered page card", () => {
    const para = `<p>${"word ".repeat(120)}</p>`;
    initEditor(para.repeat(12));
    expect(document.body.classList.contains("page-view-active")).toBe(true);
    expect(labels()).toEqual([]);
    expect(document.querySelectorAll(".page-view-page-start")).toHaveLength(1);
    expect(document.querySelectorAll(".page-view-page-footer")).toHaveLength(1);
    expect(
      document.querySelectorAll(".page-view-page-footer .page-view-page-label"),
    ).toHaveLength(0);
    expect(document.querySelectorAll(".page-view-page-gap")).toHaveLength(0);
    expect(document.querySelectorAll(".page-view-page-marker")).toHaveLength(0);
  });

  it("shows an empty page for consecutive breaks and hides a leading break", () => {
    initEditor(
      "<p>\\newpage</p><p>one</p><p>\\newpage</p><p>\\newpage</p><p>two</p>",
    );
    emitExtensionEvent("frontmatterChanged", { yaml: "page-view: true" });
    expect(labels()).toEqual(["Page 1", "Page 2", "Page 3"]);
    expect(document.querySelectorAll(".page-view-empty-page")).toHaveLength(1);
    expect(document.querySelectorAll(".page-view-leading")).toHaveLength(1);
  });

  it("Backspace at the start of a page removes the break; undo restores it", () => {
    initEditor(
      "<p>one</p><p>\\newpage</p><p>two</p><p>\\newpage</p><p>three</p>",
    );
    emitExtensionEvent("frontmatterChanged", { yaml: "page-view: true" });
    expect(labels()).toEqual(["Page 1", "Page 2", "Page 3"]);
    let twoPos = -1;
    editor.state.doc.forEach((node, pos) => {
      if (node.textContent === "two") twoPos = pos;
    });
    expect(twoPos).toBeGreaterThan(-1);
    editor.commands.setTextSelection(twoPos + 1);
    editor.view.dom.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Backspace", bubbles: true }),
    );
    expect(labels()).toEqual(["Page 1", "Page 2"]);
    // Page text is intact — the token paragraph went, nothing merged into it.
    expect(editor.state.doc.textContent).toContain("onetwo");
    expect(editor.state.doc.textContent).not.toContain("\\newpagetwo");
    editor.commands.undo();
    expect(labels()).toEqual(["Page 1", "Page 2", "Page 3"]);
    expect(editor.state.doc.textContent).toContain("\\newpage");
  });

  it("Delete at the end of a page removes the following break", () => {
    initEditor("<p>one</p><p>\\newpage</p><p>two</p>");
    emitExtensionEvent("frontmatterChanged", { yaml: "page-view: true" });
    editor.commands.setTextSelection(4); // end of "one"
    editor.view.dom.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Delete", bubbles: true }),
    );
    // The last `\newpage` token is gone, so the document is unnumbered.
    expect(labels()).toEqual([]);
    expect(editor.state.doc.textContent).toBe("onetwo");
  });

  it("a horizontal rule is ordinary content inside a page, not a split", () => {
    initEditor("<p>one</p><hr><p>two</p>");
    emitExtensionEvent("frontmatterChanged", { yaml: "page-view: true" });
    expect(labels()).toEqual([]);
    const rule = document.querySelector("hr");
    expect(rule?.classList.contains("page-view-node")).toBe(true);
    expect(document.querySelectorAll(".page-view-break")).toHaveLength(0);
  });

  it("a marked token is ordinary text, matching export", () => {
    initEditor("<p>one</p><p><strong>\\newpage</strong></p><p>two</p>");
    emitExtensionEvent("frontmatterChanged", { yaml: "page-view: true" });
    expect(labels()).toEqual([]);
    expect(document.querySelectorAll(".page-view-break")).toHaveLength(0);
  });

  it("Backspace works when the page starts with a blockquote", () => {
    initEditor(
      "<p>one</p><p>\\newpage</p><blockquote><p>quoted</p></blockquote>",
    );
    emitExtensionEvent("frontmatterChanged", { yaml: "page-view: true" });
    expect(labels()).toEqual(["Page 1", "Page 2"]);
    let quotedPos = -1;
    editor.state.doc.descendants((node, pos) => {
      if (node.textContent === "quoted" && node.type.name === "paragraph")
        quotedPos = pos;
    });
    editor.commands.setTextSelection(quotedPos + 1);
    editor.view.dom.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Backspace", bubbles: true }),
    );
    // The last `\newpage` token is gone, so the document is unnumbered.
    expect(labels()).toEqual([]);
    expect(editor.state.doc.textContent).toContain("quoted");
    expect(editor.state.doc.textContent).not.toContain("\\newpage");
  });

  it("Backspace at document start does not delete an invisible leading break", () => {
    initEditor("<p>\\newpage</p><p>one</p>");
    emitExtensionEvent("frontmatterChanged", { yaml: "page-view: true" });
    editor.commands.setTextSelection(11); // start of "one"
    editor.view.dom.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Backspace", bubbles: true }),
    );
    expect(editor.state.doc.textContent).toContain("\\newpage");
  });

  it("a selection merely covering a break keeps default deletion", () => {
    initEditor("<p>one</p><p>\\newpage</p><p>two</p>");
    emitExtensionEvent("frontmatterChanged", { yaml: "page-view: true" });
    editor.commands.setTextSelection({
      from: 1,
      to: editor.state.doc.content.size,
    });
    editor.view.dom.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Backspace", bubbles: true }),
    );
    expect(editor.state.doc.textContent).not.toContain("one");
    expect(editor.state.doc.textContent).not.toContain("two");
  });

  it("is mutually exclusive with presentation mode", () => {
    initEditor("<p>one</p><p>\\newpage</p><p>two</p>");
    emitExtensionEvent("frontmatterChanged", { yaml: "page-view: true" });
    expect(document.body.classList.contains("page-view-active")).toBe(true);
    emitExtensionEvent("presentationModeChanged", { active: true });
    expect(document.body.classList.contains("page-view-active")).toBe(false);
    emitExtensionEvent("presentationModeChanged", { active: false });
    expect(document.body.classList.contains("page-view-active")).toBe(true);
  });

  it("toggle off writes only page-view: false and toggle on restores the bytes", () => {
    const original =
      "---\ntitle: Example\n# keep this comment\ntags: [a, b]\n---\n\nBody line\n";
    const off = editFrontmatterField(original, "page-view", false);
    expect(off.ok).toBe(true);
    if (!off.ok) return;
    expect(off.content).toBe(
      "---\ntitle: Example\n# keep this comment\ntags: [a, b]\npage-view: false\n---\n\nBody line\n",
    );
    const on = deleteFrontmatterField(off.content, "page-view");
    expect(on.ok).toBe(true);
    if (on.ok) expect(on.content).toBe(original);
  });

  it("can combine with focus mode", () => {
    initEditor("<p>one</p><p>\\newpage</p><p>two</p>");
    document.body.classList.add("flow-focus-mode");
    emitExtensionEvent("frontmatterChanged", { yaml: "page-view: true" });
    expect(document.body.classList.contains("page-view-active")).toBe(true);
    expect(document.body.classList.contains("flow-focus-mode")).toBe(true);
    document.body.classList.remove("flow-focus-mode");
  });

  it("view.pageView command toggles through the frontmatter service", () => {
    initEditor("<p>one</p><p>\\newpage</p><p>two</p>");
    const service = createFrontmatterService();
    service.loadFromDocument("---\ntitle: Example\n---\n\n<p>one</p>");
    const off = onExtensionEvent("flowPropertyChange", (change) =>
      applyFrontmatterPropertyChange(service, change),
    );
    try {
      // Default on with no page-view key in the file.
      expect(document.body.classList.contains("page-view-active")).toBe(true);
      expect(labels()).toEqual(["Page 1", "Page 2"]);
      runEditorCommand("view.pageView", editor);
      expect(service.getParsed()).toMatchObject({
        title: "Example",
        "page-view": false,
      });
      expect(document.body.classList.contains("page-view-active")).toBe(false);
      expect(labels()).toEqual([]);
      runEditorCommand("view.pageView", editor);
      expect(service.getParsed()).not.toHaveProperty("page-view");
      expect(document.body.classList.contains("page-view-active")).toBe(true);
      expect(labels()).toEqual(["Page 1", "Page 2"]);
    } finally {
      off();
    }
  });

  it("toggle off writes page-view: false and toggle on removes the key", () => {
    initEditor("<p>one</p>");
    const changes: unknown[] = [];
    const off = onExtensionEvent("flowPropertyChange", (detail) =>
      changes.push(detail),
    );
    emitExtensionEvent("togglePageView");
    emitExtensionEvent("frontmatterChanged", { yaml: "page-view: false" });
    emitExtensionEvent("togglePageView");
    off();
    expect(changes).toEqual([
      { key: "page-view", value: false },
      { key: "page-view", remove: true },
    ]);
  });
});
