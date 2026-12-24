/**
 * Footnote preservation.
 *
 * Marked has no footnote syntax: `[^1]: Note` parsed as a link reference
 * definition (and vanished), and `Text[^1]` became a link to "Note", so save
 * wrote `Text[^1](Note)`. These tokenizers claim both forms first and keep
 * them verbatim as the existing raw-HTML atoms (`genericHtmlInline` /
 * `genericHtmlBlock`, which render their raw text as-is), so no new node type
 * reaches the schema, export walkers or document-model parity contract.
 */

import { Extension } from "@tiptap/core";
import type { TipTapPlugin } from "../core/tipTapPlugin";

const REF_RE = /^\[\^[^\]\s]+\](?!:)/;
// The definition line, its lazy continuation lines, and indented paragraphs
// that follow blank lines, stopping at the next definition.
const DEF_RE =
  /^ {0,3}\[\^[^\]\s]+\]:[^\n]*(?:\n(?! {0,3}\[\^[^\]\s]+\]:)[^\n]*\S[^\n]*)*(?:\n+(?: {4}|\t)[^\n]*(?:\n(?! {0,3}\[\^)[^\n]*\S[^\n]*)*)*/;

export const FootnoteReference = Extension.create({
  name: "footnoteReference",
  markdownTokenName: "footnoteRef",
  markdownTokenizer: {
    name: "footnoteRef",
    level: "inline",
    start: (src: string) => src.indexOf("[^"),
    tokenize: (src: string) => {
      const match = REF_RE.exec(src);
      return match
        ? { type: "footnoteRef", raw: match[0], text: match[0] }
        : undefined;
    },
  },
  parseMarkdown: (token: { text?: string }) => ({
    type: "genericHtmlInline",
    attrs: { rawHtml: token.text ?? "" },
  }),
});

export const FootnoteDefinition = Extension.create({
  name: "footnoteDefinition",
  markdownTokenName: "footnoteDef",
  markdownTokenizer: {
    name: "footnoteDef",
    level: "block",
    start: (src: string) => src.search(/^ {0,3}\[\^[^\]\s]+\]:/m),
    tokenize: (src: string) => {
      const match = DEF_RE.exec(src);
      return match
        ? { type: "footnoteDef", raw: match[0], text: match[0] }
        : undefined;
    },
  },
  parseMarkdown: (token: { text?: string }) => ({
    type: "genericHtmlBlock",
    attrs: { rawHtml: token.text ?? "" },
  }),
});

export const plugin: TipTapPlugin = {
  name: "footnotePreservation",
  build(_ctx) {
    return [FootnoteReference, FootnoteDefinition];
  },
};
