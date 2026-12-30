/**
 * Review comments browser harness (spec 203): production editor extensions,
 * the production load/save path, the Review tab and real dialogs, with the
 * VS Code API stubbed for status messages.
 */

import { Editor } from "@tiptap/core";
import { common, createLowlight } from "lowlight";
import {
  buildEditorExtensions,
  setMarkdownContentWithoutHistory,
} from "../../../webview/core/editorExtensions";
import { createEditorState } from "../../../webview/core/editorState";
import { restoreFrontmatter } from "../../../webview/core/editorSync";
import { getEditorMarkdownForSync } from "../../../webview/utils/markdownSerialization";
import { setPreserveHtmlComments } from "../../../webview/extensions/htmlComment";
import { mountReviewTab } from "../../../webview/features/reviewTab";
import { openBlockMenu } from "../../../webview/core/blockMenu";
import { setCurrentDocumentPath } from "../../../webview/core/documentPath";
import { emitExtensionEvent } from "../../../webview/core/extensionEventBus";
import { featureRegistry } from "../../../webview/core/featureRegistry";
import "../../../webview/features/pageView";
import { TextSelection } from "@tiptap/pm/state";

setPreserveHtmlComments(true);

const posted: Array<{ type: string }> = [];
(window as unknown as { vscode: unknown }).vscode = {
  postMessage: (message: { type: string }) => posted.push(message),
};

const state = createEditorState();
const element = document.getElementById("editor");
if (!element) throw new Error("review-comments harness: #editor missing");
const reviewContainer = document.getElementById("review");
if (!reviewContainer) throw new Error("review-comments harness: #review missing");

const editor = new Editor({
  element,
  extensions: buildEditorExtensions({
    state,
    scheduleTocPaneSelectionRefresh: () => undefined,
    lowlight: createLowlight(common),
  }),
  editorProps: { attributes: { class: "markdown-editor" } },
});
state.editor = editor;
setCurrentDocumentPath("docs/release-plan.md");
featureRegistry.initAll(editor, {
  vscode: { postMessage: () => undefined },
  setState: () => undefined,
  getEditor: () => editor,
  immediateUpdate: () => undefined,
  tocPaneOptions: {},
} as never);

let ready = false;
editor.on("create", () => {
  ready = true;
  document.dispatchEvent(new CustomEvent("editor-ready"));
});
if (editor.isInitialized) {
  ready = true;
  document.dispatchEvent(new CustomEvent("editor-ready"));
}

const reviewTab = mountReviewTab(reviewContainer, () => editor);

function findTextPosition(needle: string): { pos: number; text: string } {
  let found: { pos: number; text: string } | null = null;
  editor.state.doc.descendants((node, pos) => {
    if (found) return false;
    if (node.isText && node.text && node.text.includes(needle)) {
      found = { pos, text: node.text };
      return false;
    }
    return true;
  });
  if (!found) throw new Error(`text not found: ${needle}`);
  return found;
}

export interface ReviewHarnessApi {
  isReady(): boolean;
  setMarkdown(md: string): void;
  getMarkdown(): string;
  selectText(needle: string): void;
  setCaret(needle: string): void;
  focusEnd(): void;
  setTheme(theme: "light" | "dark"): void;
  setPageView(active: boolean): void;
  openInsertMenu(): void;
  getSelection(): {
    type: string;
    from: number;
    node: string | null;
    inComment: boolean;
  };
  postedTypes(): string[];
  postedMessages(): Array<Record<string, unknown>>;
  refreshReview(): void;
}

const api: ReviewHarnessApi = {
  isReady: () => ready,
  setMarkdown(md: string): void {
    const body = state.frontmatterService.loadFromDocument(md);
    state.isUpdating = true;
    setMarkdownContentWithoutHistory(editor, body);
    state.isUpdating = false;
  },
  getMarkdown(): string {
    return restoreFrontmatter(
      getEditorMarkdownForSync(editor),
      state.frontmatterService.getRawYaml(),
      state.frontmatterService.getBodySeparator(),
    );
  },
  selectText(needle: string): void {
    const { pos, text } = findTextPosition(needle);
    const start = pos + text.indexOf(needle);
    editor.view.focus();
    editor.view.dispatch(
      editor.state.tr.setSelection(
        TextSelection.create(editor.state.doc, start, start + needle.length),
      ),
    );
  },
  setCaret(needle: string): void {
    const { pos, text } = findTextPosition(needle);
    const start = pos + text.indexOf(needle);
    editor.view.focus();
    editor.view.dispatch(
      editor.state.tr.setSelection(
        TextSelection.create(editor.state.doc, start),
      ),
    );
  },
  focusEnd(): void {
    editor.view.focus();
    const pos = Math.max(1, editor.state.doc.content.size - 1);
    editor.view.dispatch(
      editor.state.tr.setSelection(TextSelection.create(editor.state.doc, pos)),
    );
  },
  setTheme(theme: "light" | "dark"): void {
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.setAttribute("data-theme-preset", "flow");
    document.body.setAttribute("data-theme", theme);
  },
  setPageView(active: boolean): void {
    emitExtensionEvent("frontmatterChanged", {
      yaml: active ? null : "page-view: false",
    });
  },
  openInsertMenu(): void {
    const { from } = editor.state.selection;
    const coords = editor.view.coordsAtPos(from);
    const anchor = new DOMRect(coords.left, coords.top, 0, coords.bottom - coords.top);
    openBlockMenu({ editor, anchor, surface: "blockMenu" });
  },
  getSelection(): {
    type: string;
    from: number;
    node: string | null;
    inComment: boolean;
  } {
    const selection = editor.state.selection;
    const json = selection.toJSON() as { type: string };
    const nodeSelection = selection as { node?: { type: { name: string } } };
    let inComment = !!nodeSelection.node?.type.name.startsWith("obsidianComment");
    for (let depth = selection.$from.depth; depth > 0; depth--) {
      if (
        selection.$from.node(depth).type.name.startsWith("obsidianComment")
      ) {
        inComment = true;
        break;
      }
    }
    return {
      type: json.type,
      from: selection.from,
      node: nodeSelection.node?.type.name ?? null,
      inComment,
    };
  },
  postedTypes: () => posted.map((m) => m.type),
  postedMessages: () => posted as Array<Record<string, unknown>>,
  refreshReview: () => reviewTab.refresh(),
};

(window as unknown as { reviewAPI: ReviewHarnessApi }).reviewAPI = api;
