/**
 * Agent edit review harness (spec 142): the production extension list, the
 * production review wiring (`installAgentReview`), the external update queue
 * and the conflict bar, with the VS Code API stubbed so posted messages can be
 * read back.
 *
 * Exposed API on window.agentReviewAPI:
 *   isReady()                 → boolean
 *   load(md)                  → load like a file open (no review)
 *   externalWrite(md)         → an external write while idle (review opens)
 *   typeAndConflict(text, md) → type `text`, then an external write (conflict)
 *   getMarkdown()             → production save path
 *   posted()                  → message types posted to the host
 *   saves()                   → number of saves requested
 *   setTheme(theme)           → "light" | "dark"
 */

import { Editor } from "@tiptap/core";
import { common, createLowlight } from "lowlight";
import { buildEditorExtensions } from "../../../webview/core/editorExtensions";
import { createEditorState } from "../../../webview/core/editorState";
import { getEditorMarkdownForSync } from "../../../webview/utils/markdownSerialization";
import { installAgentReview } from "../../../webview/core/agentReviewController";
import { createExternalUpdateQueue } from "../../../webview/core/externalUpdateQueue";
import { createExternalChangeBar } from "../../../webview/core/externalChangeBar";
import { dispatchHostMessage } from "../../../webview/core/hostMessageRouter";
import { MessageType } from "../../../shared/messageTypes";

const posted: Array<{ type: string }> = [];
(window as unknown as { vscode: unknown }).vscode = {
  postMessage: (m: { type: string }) => posted.push(m),
};

const state = createEditorState();
const element = document.getElementById("editor");
if (!element) throw new Error("agent-review harness: #editor missing");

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

let saves = 0;
let lastEdit = 0;
editor.on("update", ({ transaction }) => {
  if (transaction.getMeta("addToHistory") !== false) lastEdit = Date.now();
});

const getMarkdown = () => getEditorMarkdownForSync(editor);
const setContent = (md: string) =>
  editor
    .chain()
    .setMeta("addToHistory", false)
    .setContent(md, { contentType: "markdown" })
    .run();

const review = installAgentReview({
  getEditor: () => editor,
  anchor: () => document.getElementById("editor"),
  save: () => {
    saves++;
  },
  // Fixed clock: the bar's time is in the visual baselines.
  now: () => new Date(2026, 10, 1, 12, 4),
});
const bar = createExternalChangeBar({
  anchor: () => document.getElementById("editor"),
  onReload: () => queue.reload(),
  onKeepMine: () => queue.keepMine(),
  onReviewMerge: () => queue.reviewMerge(),
});
const queue = createExternalUpdateQueue<number>({
  now: () => Date.now(),
  setTimer: (fn, ms) => window.setTimeout(fn, ms),
  clearTimer: (h) => window.clearTimeout(h),
  getCurrent: getMarkdown,
  getLastEditTime: () => lastEdit,
  apply: (md, { baseline }) => {
    setContent(md);
    queue.noteSynced(getMarkdown());
    review.onExternalApplied(md, baseline);
  },
  showConflict: () =>
    bar.show({ source: review.getAgentName() ? "agent" : "unknown" }),
  hideConflict: () => bar.hide(),
  reviewMerge: (v) => review.reviewMerge(v),
  idleMs: 300,
});

const ctx = {
  getEditor: () => editor,
  vscode: { postMessage: () => undefined },
  getCurrentFrontmatter: () => null,
};

const api = {
  isReady: () => editor.isInitialized,
  load(md: string) {
    setContent(md);
    queue.noteSynced(getMarkdown());
  },
  externalWrite(md: string) {
    lastEdit = 0;
    queue.receive(md);
  },
  typeAndConflict(text: string, md: string) {
    editor.commands.focus("end");
    editor.commands.insertContent(text);
    lastEdit = 0;
    queue.receive(md);
  },
  setAgent(name: string | null) {
    dispatchHostMessage(
      { type: MessageType.REVIEW_SOURCE, agentName: name },
      ctx,
    );
  },
  getMarkdown,
  posted: () => posted.map((m) => m.type),
  saves: () => saves,
  setTheme(theme: "light" | "dark") {
    document.documentElement.dataset.theme = theme;
    document.body.dataset.theme = theme;
  },
};

(window as unknown as { agentReviewAPI: typeof api }).agentReviewAPI = api;
