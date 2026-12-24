import type { ExtensionSerializer } from "../types";
import * as wikilink from "./wikilink/serialize";
import * as githubAlert from "./githubAlert/serialize";
import * as linkedContent from "./linkedContent/serialize";
import * as tocBlock from "./tocBlock/serialize";
import * as htmlComment from "./htmlComment/serialize";
import * as obsidianComment from "./obsidianComment/serialize";
import * as genericHtml from "./genericHtml/serialize";
import * as taskListImpl from "./taskList/serialize";

export const EXTENSION_SERIALIZERS: Record<string, ExtensionSerializer<any>> = {
  wikilink,
  githubAlert,
  linkedContent,
  // linkedContentTable is LinkedContentNode.ts's table-content sibling node
  // (currently only the spreadsheet format, always mode "external") — it
  // shares linkedContent's attrs shape and visitHtml handling, so it points
  // at the same module rather than duplicating it.
  linkedContentTable: linkedContent,
  tocBlock,
  // htmlCommentBlock and htmlCommentInline get identical treatment (same
  // visitHtml) — both names point at the same module.
  htmlCommentBlock: htmlComment,
  htmlCommentInline: htmlComment,
  // Review comments are internal annotations: excluded from every export.
  obsidianCommentBlock: obsidianComment,
  obsidianCommentInline: obsidianComment,
  // genericHtmlBlock and genericHtmlInline get identical treatment (same
  // visitHtml) — both names point at the same module.
  genericHtmlBlock: genericHtml,
  genericHtmlInline: genericHtml,
  // taskList (container, no attrs) and taskItem (carries `checked`) are two
  // different node types from the same module — each needs its own
  // visitHtml pair, so they're registered as separate wrapper objects rather
  // than the module itself.
  taskList: {
    visitHtml: taskListImpl.visitHtml,
  },
  taskItem: {
    visitHtml: taskListImpl.visitHtmlItem,
  },
};
