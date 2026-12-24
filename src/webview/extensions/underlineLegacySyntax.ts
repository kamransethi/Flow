/**
 * Reads the old underline syntax `++text++` as well as `<u>text</u>`.
 *
 * Files saved by earlier versions of the editor use `++`. TipTap 3.32's
 * underline only reads `<u>`, so without this those files would show literal
 * plus signs. The file is saved as `<u>` from then on (see editorExtensions.ts).
 * The text may not start or end with a space, so `a ++ b ++ c` stays as typed.
 */

import { Underline } from "@tiptap/extension-underline";

type Lexer = { inlineTokens(src: string): unknown[] };

const LEGACY = /^\+\+(?=\S)((?:[^+\n]|\+(?!\+))*?\S)\+\+/;

type InlineTokenizer = {
  name: string;
  level: "inline";
  start(src: string): number;
  tokenize(src: string, tokens: unknown[], lexer: Lexer): unknown;
};

export function withLegacyUnderlineSyntax(
  upstream: InlineTokenizer,
): InlineTokenizer {
  return {
    ...upstream,
    start(src) {
      const legacy = src.indexOf("++");
      const current = upstream.start(src);
      if (legacy < 0) return current;
      return current < 0 ? legacy : Math.min(legacy, current);
    },
    tokenize(src, tokens, lexer) {
      const match = LEGACY.exec(src);
      if (!match) return upstream.tokenize(src, tokens, lexer);
      return {
        type: "underline",
        raw: match[0],
        text: match[1],
        tokens: lexer.inlineTokens(match[1]),
      };
    },
  };
}

/** Built on use, so importing this file needs no TipTap runtime. */
export function underlineMarkdownTokenizer(): InlineTokenizer {
  return withLegacyUnderlineSyntax(
    Underline.config.markdownTokenizer as InlineTokenizer,
  );
}
