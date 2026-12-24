// Types only — no runtime imports from src/editor, src/features, src/webview, src/core, src/services (lint:arch rule 1).

export const MARKDOWN_EXTENSION_NAMES = [
  "githubAlert",
  "wikilink",
  "linkedContent",
  "linkedContentTable",
  "tocBlock",
  "htmlCommentBlock",
  "htmlCommentInline",
  "obsidianCommentBlock",
  "obsidianCommentInline",
  "genericHtmlBlock",
  "genericHtmlInline",
  "taskList",
  "taskItem",
] as const;

export type MarkdownExtensionName = (typeof MARKDOWN_EXTENSION_NAMES)[number];

export interface GithubAlertAttrs {
  alertType: "NOTE" | "TIP" | "IMPORTANT" | "WARNING" | "CAUTION";
}

export interface WikilinkAttrs {
  identifier: string;
  alias: string;
  broken: boolean;
  embedded: boolean;
}

export interface LinkedContentAttrs {
  format: string;
  mode: "inline" | "external";
  filePath: string | null;
  name: string | null;
}

export interface TocBlockAttrs {
  language: "toc";
}

export interface HtmlCommentAttrs {
  // htmlCommentBlock/htmlCommentInline store their raw text (including
  // delimiters) as a single text child, not as attrs — this interface
  // documents the reconstructed shape serialize.ts/markdown.ts work with.
  raw: string;
}

export interface GenericHtmlAttrs {
  rawHtml: string;
}

export interface TaskItemAttrs {
  checked: boolean;
}

export interface MermaidAttrs {
  language: string;
}

export interface OfkAttrs {
  language: string;
  /** The fence info's view title, or null for the first view. */
  view: string | null;
  /** Unknown info-string words after `ofk`, kept verbatim. */
  extras: string[];
}

export interface TableAttrs {
  dataContentWidth: null; // always null both ways today — see editorExtensions.ts:241-245
}

export interface OrderedListAttrs {
  start: number;
}
