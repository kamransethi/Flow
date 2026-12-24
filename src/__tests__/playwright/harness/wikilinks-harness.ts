/**
 * Wikilinks Test Harness for Playwright Component Tests
 *
 * Initializes a TipTap editor with WikilinkNode + WikilinkSuggestion extensions
 * and exposes a minimal API on `window` for Playwright to drive without any
 * VS Code dependency.
 *
 * Pre-seeded note index:
 *   "active-note"   → title "Active Note"   (valid, blue)
 *   "another-note"  → title "Another Note"  (valid, blue)
 *   "missing-note"  is NOT in the index     (broken, red)
 *
 * Mock vscode API captures all postMessage calls. `getWikilinkPreview`
 * messages are answered with a LINK_PREVIEW payload rendered by the real
 * `showLinkPreviewTooltip`, so hover tests exercise production rendering.
 *
 * Exposed API:
 *   window.editorAPI.setMarkdown(md: string): void
 *   window.editorAPI.getMarkdown(): string
 *   window.editorAPI.setNoteIndex(ids: string[], titles: Record<string,string>): void
 *   window.editorAPI.getLastMessage(): unknown
 *   window.editorAPI.getCapturedMessages(): unknown[]
 *   window.editorAPI.clearMessages(): void
 *   window.editorAPI.isReady(): boolean
 */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import Paragraph from "@tiptap/extension-paragraph";
import {
  Table,
  TableRow,
  TableHeader,
  TableCell,
} from "@tiptap/extension-table";
import Link from "@tiptap/extension-link";
import {
  WikilinkNode,
  setWikilinkNoteIndex,
  setWikilinkTitleMap,
} from "../../../webview/extensions/WikilinkNode";
import {
  WikilinkSuggestion,
  setWikilinkSuggestionNotes,
} from "../../../webview/extensions/WikilinkSuggestion";
import { onExtensionEvent } from "../../../webview/core/extensionEventBus";
import { postTypedMessage, MessageType } from "../../../shared/messageTypes";
import { showLinkPreviewTooltip } from "../../../webview/features/linkPreviewTooltip";
import type { HostMessageContext } from "../../../webview/core/hostMessageRouter";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface WikilinkNote {
  identifier: string;
  title: string;
  fsPath: string;
  aliases: string[];
  sections: { label: string; level: number }[];
}

// ---------------------------------------------------------------------------
// Mock vscode API — captures messages and auto-responds to preview requests
// ---------------------------------------------------------------------------

const capturedMessages: unknown[] = [];

interface MockPreview {
  excerpt: string;
  broken: boolean;
  title?: string;
  sectionMissing?: boolean;
  references?: {
    total: number;
    sources: Array<{ path: string; title: string }>;
  };
}

const MOCK_PREVIEWS: Record<string, MockPreview> = {
  "other#Setting": {
    title: "Other Doc › Setting",
    excerpt: "## Setting\n\nOnly the setting section text.",
    broken: false,
  },
  "other#Nope": {
    title: "Other Doc",
    sectionMissing: true,
    excerpt: "# Other Doc\n\nTop of the other note.",
    broken: false,
  },
  "active-note": {
    excerpt:
      "## Active Note\n\nThis is a detailed preview of the Active Note content.\n\nSecond paragraph of the note.\n\n[...] *(+ 8 lines)*",
    broken: false,
    references: {
      total: 2,
      sources: [
        { path: "notes/project-plan.md", title: "Project Plan" },
        { path: "notes/today.md", title: "Today" },
      ],
    },
  },
  "another-note": {
    excerpt: "Preview content for Another Note.",
    broken: false,
  },
  "missing-note": { excerpt: "", broken: true },
  "notebooks/notebook-guide": {
    excerpt:
      "## Notebook Guide\n\nThe notebook guide explains how a shared notebook is organised. Contributors capture notes in the capture form or import Markdown files from a folder.\n\n## Structure\n\nEvery notebook uses three folders:\n\n1. **Inbox** — Unfiled captures land here first\n2. **Projects** — Active work grouped by topic\n3. **Archive** — Finished notes kept for reference\n\n[...] *(+ 50 lines)*",
    broken: false,
    references: {
      total: 12,
      sources: [
        { path: "architecture/api-gateway.md", title: "API Gateway" },
        { path: "workflow/note-orchestration.md", title: "Note Orchestration" },
        { path: "workflow/review-checklist.md", title: "Review Checklist" },
        { path: "decisions/review-workflow.md", title: "Review Workflow" },
        { path: "data/notebook-codes.txt", title: "Notebook Codes" },
        { path: "data/error-codes.txt", title: "Error Codes" },
        { path: "reports/monthly-notes.md", title: "Monthly Notes Report" },
        { path: "reports/tag-analysis.md", title: "Tag Analysis" },
        { path: "policies/backup-review.md", title: "Backup Review" },
        {
          path: "onboarding/new-contributor-guide.md",
          title: "New Contributor Guide",
        },
      ],
    },
  },
};

(window as unknown as Record<string, unknown>).vscode = {
  postMessage(msg: unknown) {
    capturedMessages.push(msg);
    const m = msg as Record<string, string>;

    // Reply as the extension host would, through the real tooltip renderer.
    if (m.type === "getWikilinkPreview") {
      const id = m.identifier;
      const preview = MOCK_PREVIEWS[id] ?? { excerpt: "", broken: true };
      setTimeout(
        () =>
          showLinkPreviewTooltip(
            {
              identifier: id,
              linkType: "wikilink",
              excerpt: preview.excerpt || null,
              broken: preview.broken,
              title: preview.title,
              sectionMissing: preview.sectionMissing,
              references: preview.references,
            },
            hostCtx,
          ),
        0,
      );
    }
  },
};

const mockVscode = (window as unknown as Record<string, unknown>).vscode as {
  postMessage(message: unknown): void;
};
const hostCtx: HostMessageContext = {
  vscode: mockVscode,
  getEditor: () => editor,
  getCurrentFrontmatter: () => null,
};
// In the real webview, extensionBridge.ts subscribes to every ExtensionEventMap
// key and forwards it to postTypedMessage — this harness builds a bare TipTap
// editor without that feature module, so WikilinkNode's emitExtensionEvent calls
// (wikilink:open, wikilink:preview) would otherwise go unheard. Mirror just the
// two wikilink events here instead of pulling in the full feature bootstrap.
onExtensionEvent("wikilink:open", (payload) => {
  postTypedMessage(MessageType.OPEN_WIKILINK, payload);
});
onExtensionEvent("wikilink:preview", (payload) => {
  postTypedMessage(MessageType.GET_WIKILINK_PREVIEW, payload);
});

// ---------------------------------------------------------------------------
// Default note index
// ---------------------------------------------------------------------------

const DEFAULT_NOTES: WikilinkNote[] = [
  {
    identifier: "active-note",
    title: "Active Note",
    fsPath: "/vault/active-note.md",
    aliases: [],
    sections: [],
  },
  {
    identifier: "another-note",
    title: "Another Note",
    fsPath: "/vault/another-note.md",
    aliases: [],
    sections: [],
  },
  {
    identifier: "notebooks/notebook-guide",
    title: "Notebook Guide",
    fsPath: "/vault/notebooks/notebook-guide.md",
    aliases: [],
    sections: [],
  },
];

function seedNoteIndex(notes: WikilinkNote[]): void {
  const ids = notes.map((n) => n.identifier);
  const titleMap = new Map(
    notes.map((n) => [n.identifier.toLowerCase(), n.title]),
  );
  setWikilinkNoteIndex(ids);
  setWikilinkTitleMap(titleMap);
  setWikilinkSuggestionNotes(notes);
}

// ---------------------------------------------------------------------------
// Editor initialisation
// ---------------------------------------------------------------------------

const mountEl = document.getElementById("editor")!;
let ready = false;

const editor = new Editor({
  element: mountEl,
  extensions: [
    StarterKit.configure({
      paragraph: false,
      link: false,
    }),
    Paragraph,
    Table.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
    Markdown.configure({
      markedOptions: { gfm: true, breaks: true },
    }),
    Link.configure({ openOnClick: false }).extend({
      inclusive() {
        return false;
      },
      renderMarkdown(node: any, h: any) {
        const href = node.attrs?.href || "";
        const text = h.renderChildren(node);
        if (href.startsWith("<") && href.endsWith(">")) {
          return `[${text}](${href})`;
        }
        if (/\s/.test(href)) {
          return `[${text}](<${href}>)`;
        }
        return `[${text}](${href})`;
      },
    }),
    WikilinkNode,
    WikilinkSuggestion,
  ],
  content: "",
  onCreate() {
    ready = true;
  },
});

// Seed default index after editor initialises
seedNoteIndex(DEFAULT_NOTES);

// ---------------------------------------------------------------------------
// Exposed API
// ---------------------------------------------------------------------------

function preprocessMarkdownLinks(md: string): string {
  // Wrap bare-space hrefs in angle brackets so marked parses them as links.
  // CommonMark requires <...> around hrefs that contain spaces.
  return md.replace(
    /\[([^\]]*)\]\(([^<>()\n]*\s[^<>()\n]*)\)/g,
    (_, text, href) => `[${text}](<${href.trim()}>)`,
  );
}

(window as unknown as Record<string, unknown>).editorAPI = {
  setMarkdown(md: string): void {
    editor.commands.setContent(preprocessMarkdownLinks(md), {
      contentType: "markdown",
    } as Parameters<typeof editor.commands.setContent>[1]);
  },
  getMarkdown(): string {
    return (editor as unknown as { getMarkdown(): string }).getMarkdown();
  },
  setNoteIndex(ids: string[], titles: Record<string, string>): void {
    const notes: WikilinkNote[] = ids.map((id) => ({
      identifier: id,
      title: titles[id] ?? id,
      fsPath: `/vault/${id}.md`,
      aliases: [],
      sections: [],
    }));
    seedNoteIndex(notes);
  },
  getLastMessage(): unknown {
    return capturedMessages[capturedMessages.length - 1] ?? null;
  },
  getCapturedMessages(): unknown[] {
    return [...capturedMessages];
  },
  clearMessages(): void {
    capturedMessages.length = 0;
  },
  isReady(): boolean {
    return ready;
  },
};
