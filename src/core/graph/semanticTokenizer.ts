/**
 * BERT uncased WordPiece tokenizer for all-MiniLM-L6-v2 (spec 165). Matches
 * transformers.js `AutoTokenizer` ids without depending on it: normalise
 * (drop controls, map whitespace, pad CJK, lowercase, strip accents), split
 * on whitespace and punctuation, then greedy longest-match WordPiece.
 */

export interface WordPieceTokenizerJson {
  model: { vocab: Record<string, number> };
}

export interface WordPieceTokenizer {
  /** Token ids including `[CLS]` and `[SEP]`, at most `maxTokens` long. */
  encode(text: string, maxTokens?: number): number[];
}

const MAX_WORD_CHARS = 100;

function isWhitespace(c: string): boolean {
  return (
    c === " " || c === "\t" || c === "\n" || c === "\r" || /\p{Zs}/u.test(c)
  );
}

function isControl(c: string): boolean {
  if (c === "\t" || c === "\n" || c === "\r") return false;
  return /\p{Cc}|\p{Cf}/u.test(c);
}

function isPunct(c: string): boolean {
  const cp = c.codePointAt(0) ?? 0;
  if (
    (cp >= 33 && cp <= 47) ||
    (cp >= 58 && cp <= 64) ||
    (cp >= 91 && cp <= 96) ||
    (cp >= 123 && cp <= 126)
  ) {
    return true;
  }
  return /\p{P}/u.test(c);
}

function isCjk(cp: number): boolean {
  return (
    (cp >= 0x4e00 && cp <= 0x9fff) ||
    (cp >= 0x3400 && cp <= 0x4dbf) ||
    (cp >= 0x20000 && cp <= 0x2a6df) ||
    (cp >= 0x2a700 && cp <= 0x2b73f) ||
    (cp >= 0x2b740 && cp <= 0x2b81f) ||
    (cp >= 0x2b820 && cp <= 0x2ceaf) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0x2f800 && cp <= 0x2fa1f)
  );
}

function normalize(text: string): string {
  let out = "";
  for (const c of text) {
    const cp = c.codePointAt(0) ?? 0;
    if (cp === 0 || cp === 0xfffd || isControl(c)) continue;
    if (isWhitespace(c)) {
      out += " ";
    } else if (isCjk(cp)) {
      out += ` ${c} `;
    } else {
      out += c;
    }
  }
  return out
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "");
}

function preTokenize(text: string): string[] {
  const words: string[] = [];
  let cur = "";
  for (const c of text) {
    if (isWhitespace(c)) {
      if (cur) words.push(cur);
      cur = "";
    } else if (isPunct(c)) {
      if (cur) words.push(cur);
      words.push(c);
      cur = "";
    } else {
      cur += c;
    }
  }
  if (cur) words.push(cur);
  return words;
}

function requireId(vocab: Map<string, number>, token: string): number {
  const id = vocab.get(token);
  if (id === undefined) throw new Error(`Tokenizer vocab has no ${token}`);
  return id;
}

export function createWordPieceTokenizer(
  tokenizerJson: WordPieceTokenizerJson,
): WordPieceTokenizer {
  const vocab = new Map(Object.entries(tokenizerJson.model.vocab));
  const unk = requireId(vocab, "[UNK]");
  const cls = requireId(vocab, "[CLS]");
  const sep = requireId(vocab, "[SEP]");

  function wordpiece(word: string, out: number[]): void {
    const chars = Array.from(word);
    if (chars.length > MAX_WORD_CHARS) {
      out.push(unk);
      return;
    }
    const pieces: number[] = [];
    let start = 0;
    while (start < chars.length) {
      let end = chars.length;
      let found: number | undefined;
      while (start < end) {
        const sub = (start > 0 ? "##" : "") + chars.slice(start, end).join("");
        found = vocab.get(sub);
        if (found !== undefined) break;
        end--;
      }
      if (found === undefined) {
        out.push(unk);
        return;
      }
      pieces.push(found);
      start = end;
    }
    out.push(...pieces);
  }

  return {
    encode(text: string, maxTokens = 256): number[] {
      const ids: number[] = [];
      for (const w of preTokenize(normalize(text))) wordpiece(w, ids);
      return [cls, ...ids.slice(0, Math.max(0, maxTokens - 2)), sep];
    },
  };
}
