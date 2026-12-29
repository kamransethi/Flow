/**
 * @jest-environment jsdom
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import {
  PageViewExtension,
  computePageViewLayout,
} from "../../webview/features/pageView";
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

describe("page view frontmatter opt-in", () => {
  it("reads page-view: true only", () => {
    expect(isPageViewYaml("page-view: true")).toBe(true);
    expect(isPageViewYaml("page-view: 'true'")).toBe(true);
    expect(isPageViewYaml("page-view: false")).toBe(false);
    expect(isPageViewYaml("title: Example\npage-view: false")).toBe(false);
    expect(isPageViewYaml(null)).toBe(false);
    expect(isPageViewYaml("")).toBe(false);
    expect(isPageViewEnabled({ "page-view": true })).toBe(true);
    expect(isPageViewEnabled({ "page-view": false })).toBe(false);
    expect(isPageViewEnabled({})).toBe(false);
  });
});

describe("computePageViewLayout", () => {
  const p = { isHr: false };
  const hr = { isHr: true };

  it("keeps a divider-free document on one page", () => {
    const layout = computePageViewLayout([p, p, p]);
    expect(layout.pageCount).toBe(1);
    expect(layout.nodeKind).toEqual(["content", "content", "content"]);
  });

  it("two dividers make three pages", () => {
    const layout = computePageViewLayout([p, hr, p, hr, p]);
    expect(layout.pageCount).toBe(3);
    expect(layout.nodePage).toEqual([0, 1, 1, 2, 2]);
    expect(layout.pageFirstNode).toEqual([0, 2, 4]);
    expect(layout.pageLastNode).toEqual([0, 2, 4]);
  });

  it("ignores a leading divider (no page 0)", () => {
    const layout = computePageViewLayout([hr, p, p]);
    expect(layout.pageCount).toBe(1);
    expect(layout.nodeKind[0]).toBe("leading-divider");
    expect(layout.nodePage).toEqual([0, 0, 0]);
    expect(layout.pageFirstNode).toEqual([1]);
  });

  it("consecutive and trailing dividers keep empty authored pages", () => {
    const layout = computePageViewLayout([p, hr, hr, p, hr]);
    expect(layout.pageCount).toBe(4);
    expect(layout.pageFirstNode).toEqual([0, -1, 3, -1]);
    expect(layout.pageLastNode).toEqual([0, -1, 3, -1]);
  });

  it("treats consecutive leading dividers and leading blank lines as leading", () => {
    expect(computePageViewLayout([hr, hr, p]).nodeKind).toEqual([
      "leading-divider",
      "leading-divider",
      "content",
    ]);
    const layout = computePageViewLayout([
      { isHr: false, isBlankLine: true },
      hr,
      p,
    ]);
    expect(layout.pageCount).toBe(1);
    expect(layout.nodeKind).toEqual(["content", "leading-divider", "content"]);
  });
});

describe("page view feature", () => {
  it("stacks pages with labels and dividers only when opted in", () => {
    initEditor("<p>one</p><hr><p>two</p><hr><p>three</p>");
    expect(document.body.classList.contains("page-view-active")).toBe(false);
    expect(labels()).toEqual([]);

    emitExtensionEvent("frontmatterChanged", { yaml: "page-view: true" });
    expect(document.body.classList.contains("page-view-active")).toBe(true);
    expect(labels()).toEqual(["Page 1", "Page 2", "Page 3"]);
    expect(document.querySelectorAll(".page-view-divider")).toHaveLength(2);
    expect(document.querySelectorAll(".page-view-page-start")).toHaveLength(3);
    expect(document.querySelectorAll(".page-view-empty-page")).toHaveLength(0);

    emitExtensionEvent("frontmatterChanged", { yaml: null });
    expect(document.body.classList.contains("page-view-active")).toBe(false);
    expect(labels()).toEqual([]);
  });

  it("shows an empty page for consecutive dividers and hides a leading divider", () => {
    initEditor("<hr><p>one</p><hr><hr><p>two</p>");
    emitExtensionEvent("frontmatterChanged", { yaml: "page-view: true" });
    expect(labels()).toEqual(["Page 1", "Page 2", "Page 3"]);
    expect(document.querySelectorAll(".page-view-empty-page")).toHaveLength(1);
    expect(document.querySelectorAll(".page-view-leading")).toHaveLength(1);
  });

  it("merges pages when a divider is deleted and undo restores them", () => {
    initEditor("<p>one</p><hr><p>two</p><hr><p>three</p>");
    emitExtensionEvent("frontmatterChanged", { yaml: "page-view: true" });
    let hrPos = -1;
    editor.state.doc.forEach((node, pos) => {
      if (hrPos === -1 && node.type.name === "horizontalRule") hrPos = pos;
    });
    expect(hrPos).toBeGreaterThan(-1);
    const tr = editor.state.tr.delete(hrPos, hrPos + 1);
    editor.view.dispatch(tr);
    expect(labels()).toEqual(["Page 1", "Page 2"]);
    editor.commands.undo();
    expect(labels()).toEqual(["Page 1", "Page 2", "Page 3"]);
  });

  it("is mutually exclusive with presentation mode", () => {
    initEditor("<p>one</p><hr><p>two</p>");
    emitExtensionEvent("frontmatterChanged", { yaml: "page-view: true" });
    expect(document.body.classList.contains("page-view-active")).toBe(true);
    emitExtensionEvent("presentationModeChanged", { active: true });
    expect(document.body.classList.contains("page-view-active")).toBe(false);
    emitExtensionEvent("presentationModeChanged", { active: false });
    expect(document.body.classList.contains("page-view-active")).toBe(true);
  });

  it("toggle on changes only the page-view key and toggle off restores the bytes", () => {
    const original =
      "---\ntitle: Example\n# keep this comment\ntags: [a, b]\n---\n\nBody line\n";
    const on = editFrontmatterField(original, "page-view", true);
    expect(on.ok).toBe(true);
    if (!on.ok) return;
    expect(on.content).toBe(
      "---\ntitle: Example\n# keep this comment\ntags: [a, b]\npage-view: true\n---\n\nBody line\n",
    );
    const off = deleteFrontmatterField(on.content, "page-view");
    expect(off.ok).toBe(true);
    if (off.ok) expect(off.content).toBe(original);
  });

  it("can combine with focus mode", () => {
    initEditor("<p>one</p><hr><p>two</p>");
    document.body.classList.add("flow-focus-mode");
    emitExtensionEvent("frontmatterChanged", { yaml: "page-view: true" });
    expect(document.body.classList.contains("page-view-active")).toBe(true);
    expect(document.body.classList.contains("flow-focus-mode")).toBe(true);
    document.body.classList.remove("flow-focus-mode");
  });

  it("view.pageView command toggles through the frontmatter service", () => {
    initEditor("<p>one</p><hr><p>two</p>");
    const service = createFrontmatterService();
    service.loadFromDocument("---\ntitle: Example\n---\n\n<p>one</p>");
    const off = onExtensionEvent("flowPropertyChange", (change) =>
      applyFrontmatterPropertyChange(service, change),
    );
    try {
      expect(document.body.classList.contains("page-view-active")).toBe(false);
      runEditorCommand("view.pageView", editor);
      expect(service.getParsed()).toMatchObject({
        title: "Example",
        "page-view": true,
      });
      expect(document.body.classList.contains("page-view-active")).toBe(true);
      expect(labels()).toEqual(["Page 1", "Page 2"]);
      runEditorCommand("view.pageView", editor);
      expect(service.getParsed()).not.toHaveProperty("page-view");
      expect(document.body.classList.contains("page-view-active")).toBe(false);
      expect(labels()).toEqual([]);
    } finally {
      off();
    }
  });

  it("toggle writes page-view: true and removes the key when turning off", () => {
    initEditor("<p>one</p>");
    const changes: unknown[] = [];
    const off = onExtensionEvent("flowPropertyChange", (detail) =>
      changes.push(detail),
    );
    emitExtensionEvent("togglePageView");
    emitExtensionEvent("frontmatterChanged", { yaml: "page-view: true" });
    emitExtensionEvent("togglePageView");
    off();
    expect(changes).toEqual([
      { key: "page-view", value: true },
      { key: "page-view", remove: true },
    ]);
  });
});
