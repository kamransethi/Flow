/** @jest-environment jsdom */

/**
 * Targeted diagnostic: does getEditorMarkdownForSync drop bullet list nodes?
 *
 * Uses close-to-production editor config to verify block-by-block serialization.
 */

import * as fs from "fs";
import * as path from "path";
import { Editor } from "@tiptap/core";
import { Marked } from "marked";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { ListKit, TaskList, BulletList } from "@tiptap/extension-list";
import Image from "@tiptap/extension-image";
import { OrderedListMarkdownFix } from "../../webview/extensions/orderedListMarkdownFix";
import { TaskItemClipboardFix } from "../../webview/extensions/taskItemClipboardFix";
import { BlankLinePlaceholder } from "../../webview/extensions/blankLinePlaceholder";
import { GitHubAlerts } from "../../webview/extensions/githubAlerts";
import { LinkedContentExternalParser } from "../../webview/extensions/linkedContentExternalParser";
import { SpaceFriendlyImagePaths } from "../../webview/extensions/spaceFriendlyImagePaths";
import { getEditorMarkdownForSync } from "../../webview/utils/markdownSerialization";
import {
  normalizeBlankLineGreedyTokens,
  type MarkedToken,
} from "../../webview/utils/markedLexerNormalizer";

const STRESS_TEST_DOC_PATH = path.join(__dirname, "..", "STRESS_TEST_DOC.md");

function stripFrontmatter(markdown: string): string {
  const normalized = markdown.replace(/^\uFEFF/, "");
  const match = normalized.match(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/);
  if (!match) return normalized;
  return normalized.slice(match[0].length);
}

function createProductionLikeEditor(): Editor {
  const element = document.createElement("div");
  document.body.appendChild(element);

  const m = new Marked();
  const OrigLexer = m.Lexer;
  m.Lexer = class extends (OrigLexer as any) {
    constructor(options?: object) {
      super(options ?? m.defaults);
    }
    lex(src: string) {
      const tokens = super.lex(src);
      return normalizeBlankLineGreedyTokens(tokens as MarkedToken[]);
    }
  } as typeof m.Lexer;

  return new Editor({
    element,
    extensions: [
      // Production order: LinkedContentExternalParser first (priority 1060)
      LinkedContentExternalParser,
      // SpaceFriendlyImagePaths (priority 1050)
      SpaceFriendlyImagePaths,
      GitHubAlerts,
      // Image must be registered so STRESS_TEST_DOC.md images don't throw
      // "Unknown node type: image" and silently discard all editor content.
      Image,
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4, 5, 6] },
        paragraph: true,
        codeBlock: false,
        horizontalRule: false,
        bulletList: false,
        orderedList: false,
        listItem: false,
        taskList: false,
        taskItem: false,
        listKeymap: false,
        link: false,
        gapcursor: false,
        undoRedo: { depth: 100 },
      } as any),
      Markdown.configure({
        marked: m as unknown as typeof import("marked").marked,
        markedOptions: { gfm: true, breaks: true },
      }),
      // Production pattern: BulletList registered separately (no input rules)
      BulletList.extend({
        addInputRules() {
          return [];
        },
      }),
      // Production pattern: ListKit provides only ListItem + ListKeymap
      ListKit.configure({
        bulletList: false,
        orderedList: false,
        taskList: false,
        taskItem: false,
      }),
      TaskList.configure({ HTMLAttributes: { class: "task-list" } }),
      TaskItemClipboardFix.configure({ nested: true }),
      OrderedListMarkdownFix,
      BlankLinePlaceholder,
    ],
  });
}

describe("block-by-block serialization – bullet list preservation (diagnostic)", () => {
  let editor: Editor;

  beforeAll(() => {
    editor = createProductionLikeEditor();
    const raw = fs.readFileSync(STRESS_TEST_DOC_PATH, "utf8");
    const body = stripFrontmatter(raw);
    editor.commands.setContent(body, { contentType: "markdown" });
  });

  afterAll(() => {
    editor.destroy();
  });

  it("whole-doc path includes all bullet items from stress test doc", () => {
    const md = (editor as any).getMarkdown() as string;
    // These bullets exist in the current STRESS_TEST_DOC.md (updated Aug 2026).
    // Old patterns (- **Bold Text**, - Layer 1, etc.) were removed in commit 83b6ff3.
    // Note: the link extension is disabled in this test editor, so markdown links
    // like [Normal link](url) are serialized as plain text without brackets.
    expect(md).toMatch(/- Top-level item with \*\*bold\*\*/);
    expect(md).toMatch(/- Nested item with \*italic\*/);
    expect(md).toMatch(/- \[x\] Completed task/);
    expect(md).toMatch(/- Normal link/);
  });

  it("block-by-block path includes all bullet items from stress test doc", () => {
    const md = getEditorMarkdownForSync(editor);
    expect(md).toMatch(/- Top-level item with \*\*bold\*\*/);
    expect(md).toMatch(/- Nested item with \*italic\*/);
    expect(md).toMatch(/- \[x\] Completed task/);
    expect(md).toMatch(/- Normal link/);
  });

  it("reveals which top-level nodes serialize to empty string", () => {
    const json = editor.getJSON();
    const docNodes = Array.isArray(json.content) ? json.content : [];

    const markdownManager =
      (editor as any).markdown || (editor as any).storage?.markdown;
    expect(markdownManager?.serialize).toBeDefined();

    const emptyNodes: Array<{ index: number; type: string }> = [];

    for (let i = 0; i < docNodes.length; i++) {
      const node = docNodes[i];
      const miniDoc = { type: "doc", content: [node] };
      let output: string;
      try {
        output = markdownManager.serialize(miniDoc);
      } catch {
        output = "";
      }
      if (output.length === 0) {
        emptyNodes.push({ index: i, type: node.type ?? "unknown" });
      }
    }

    // Bullet list nodes should never serialize to empty
    const emptyBulletLists = emptyNodes.filter((n) => n.type === "bulletList");
    expect(emptyBulletLists).toEqual([]);
  });

  it("block-by-block and whole-doc produce same bullet lines", () => {
    const wholeMd = (editor as any).getMarkdown() as string;
    const blockMd = getEditorMarkdownForSync(editor);

    const extractBullets = (md: string): string[] =>
      md
        .split("\n")
        .filter((l) => /^\s*- /.test(l))
        .map((l) => l.trim());

    const wholeBullets = extractBullets(wholeMd);
    const blockBullets = extractBullets(blockMd);

    if (wholeBullets.join("\n") !== blockBullets.join("\n")) {
      const missing = wholeBullets.filter((b) => !blockBullets.includes(b));
      const extra = blockBullets.filter((b) => !wholeBullets.includes(b));
      console.log("Missing bullets in block-by-block:", missing);
      console.log("Extra bullets in block-by-block:", extra);
    }

    expect(blockBullets).toEqual(wholeBullets);
  });
});
