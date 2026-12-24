/**
 * agentReviewDiff.ts — pure block and word diffs behind the agent edit review
 * (spec 142, ADR 0016). DOM-free and editor-free: the review plugin feeds it
 * one key per top-level ProseMirror node; `diffBlocks` feeds it Markdown
 * blocks.
 *
 * - `diffBlockLists`: LCS (jsdiff `diffArrays`) over block keys. A gap between
 *   two matched blocks pairs its removed and added blocks positionally into
 *   `changed` (when the caller allows the pair); the rest stay `removed` /
 *   `added`. A moved block is never a pair: it is removed in one gap and
 *   added in another.
 * - `diffWords`: word-level segments of a changed block (jsdiff LCS).
 * - `mergeBlockLists`: three-way merge of base, mine and theirs on top of
 *   the two-way LCS pairs, with block-by-block in-place conflict refinement.
 */

import { diffArrays } from "diff";

export type ReviewChangeKind = "added" | "removed" | "changed";

export interface WordSegment {
  type: "kept" | "removed" | "added";
  text: string;
}

export interface ReviewChange {
  kind: ReviewChangeKind;
  /** Snapshot block Markdown (null when added). */
  before: string | null;
  /** New block Markdown (null when removed). */
  after: string | null;
  /** Word-level diff, `changed` only. */
  segments?: WordSegment[];
}

/** A change between two block lists, by index. */
export interface BlockListChange {
  kind: ReviewChangeKind;
  /** Index in `before` (removed, changed), else the insertion index there. */
  beforeIndex: number;
  /** Index in `after` (added, changed), else the insertion index there. */
  afterIndex: number;
}

/**
 * Largest trimmed n*m the LCS table may have (about 8 MB of Uint32). Above
 * it the middle is not diffed: it is one removed run and one added run.
 */
export const MAX_LCS_CELLS = 2_000_000;

/** Match pairs from jsdiff's array LCS, bounded above MAX_LCS_CELLS. */
function lcsPairs<T>(
  a: readonly T[],
  b: readonly T[],
  eq: (x: T, y: T) => boolean,
): Array<[number, number]> {
  let start = 0;
  while (start < a.length && start < b.length && eq(a[start], b[start])) {
    start++;
  }
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && eq(a[endA - 1], b[endB - 1])) {
    endA--;
    endB--;
  }
  const pairs: Array<[number, number]> = [];
  for (let i = 0; i < start; i++) pairs.push([i, i]);
  const n = endA - start;
  const m = endB - start;
  if (n > 0 && m > 0 && n * m <= MAX_LCS_CELLS) {
    const parts = diffArrays(
      a.slice(start, endA) as T[],
      b.slice(start, endB) as T[],
      { comparator: eq },
    );
    let i = 0;
    let j = 0;
    for (const part of parts) {
      const len = part.value.length;
      if (part.added) j += len;
      else if (part.removed) i += len;
      else {
        for (let k = 0; k < len; k++) {
          pairs.push([start + i + k, start + j + k]);
        }
        i += len;
        j += len;
      }
    }
  }
  for (let k = 0; endA + k < a.length; k++) pairs.push([endA + k, endB + k]);
  return pairs;
}

/**
 * Diff two block lists. `canPair(before, after)` decides whether a removed
 * and an added block in the same gap read as one `changed` block (default:
 * always).
 */
export function diffBlockLists<T>(
  before: readonly T[],
  after: readonly T[],
  eq: (x: T, y: T) => boolean,
  canPair: (x: T, y: T) => boolean = () => true,
): BlockListChange[] {
  const out: BlockListChange[] = [];
  const pairs = lcsPairs(before, after, eq);
  let i = 0;
  let j = 0;
  const flushGap = (endI: number, endJ: number) => {
    while (i < endI || j < endJ) {
      if (i < endI && j < endJ && canPair(before[i], after[j])) {
        out.push({ kind: "changed", beforeIndex: i, afterIndex: j });
        i++;
        j++;
      } else if (i < endI) {
        out.push({ kind: "removed", beforeIndex: i, afterIndex: j });
        i++;
      } else {
        out.push({ kind: "added", beforeIndex: i, afterIndex: j });
        j++;
      }
    }
  };
  for (const [pi, pj] of pairs) {
    flushGap(pi, pj);
    i = pi + 1;
    j = pj + 1;
  }
  flushGap(before.length, after.length);
  return out;
}

const WORD_RE = /\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu;

/** Word-level segments; kept + removed rebuild `before`, kept + added `after`. */
export function diffWords(before: string, after: string): WordSegment[] {
  const key = `${before.length}:${after.length}:${before}\u0000${after}`;
  const hit = WORD_CACHE.get(key);
  if (hit) {
    WORD_CACHE.delete(key);
    WORD_CACHE.set(key, hit);
    return hit;
  }
  const segs = computeDiffWords(before, after);
  WORD_CACHE.set(key, segs);
  if (WORD_CACHE.size > WORD_CACHE_MAX) {
    const oldest = WORD_CACHE.keys().next();
    if (!oldest.done) WORD_CACHE.delete(oldest.value);
  }
  return segs;
}

/** Small LRU so typing in one block does not re-diff the others. */
const WORD_CACHE_MAX = 64;
const WORD_CACHE = new Map<string, WordSegment[]>();

function computeDiffWords(before: string, after: string): WordSegment[] {
  const a = before.match(WORD_RE) ?? [];
  const b = after.match(WORD_RE) ?? [];
  const pairs = lcsPairs(a, b, (x, y) => x === y);
  const segs: WordSegment[] = [];
  const push = (type: WordSegment["type"], text: string) => {
    if (!text) return;
    const last = segs[segs.length - 1];
    if (last?.type === type) last.text += text;
    else segs.push({ type, text });
  };
  let i = 0;
  let j = 0;
  const gap = (endI: number, endJ: number) => {
    push("removed", a.slice(i, endI).join(""));
    push("added", b.slice(j, endJ).join(""));
  };
  for (const [pi, pj] of pairs) {
    gap(pi, pj);
    push("kept", a[pi]);
    i = pi + 1;
    j = pj + 1;
  }
  gap(a.length, b.length);
  return segs;
}

/**
 * Split Markdown into top-level blocks: runs of non-blank lines, with a fenced
 * code block (``` or ~~~) kept whole even across blank lines.
 */
export function splitMarkdownBlocks(markdown: string): string[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: string[] = [];
  let current: string[] = [];
  let fence: string | null = null;
  const flush = () => {
    if (current.length) blocks.push(current.join("\n"));
    current = [];
  };
  for (const line of lines) {
    if (fence) {
      current.push(line);
      if (line.trim().startsWith(fence)) fence = null;
      continue;
    }
    const open = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (open) {
      fence = open[1];
      current.push(line);
      continue;
    }
    if (line.trim() === "") flush();
    else current.push(line);
  }
  flush();
  return blocks;
}

/** Diff snapshot Markdown against new Markdown by top-level block (AC 1, 2). */
export function diffBlocks(snapshotMd: string, nextMd: string): ReviewChange[] {
  const before = splitMarkdownBlocks(snapshotMd);
  const after = splitMarkdownBlocks(nextMd);
  return diffBlockLists(before, after, (x, y) => x === y).map((c) => {
    if (c.kind === "added") {
      return { kind: c.kind, before: null, after: after[c.afterIndex] };
    }
    if (c.kind === "removed") {
      return { kind: c.kind, before: before[c.beforeIndex], after: null };
    }
    const b = before[c.beforeIndex];
    const a = after[c.afterIndex];
    return { kind: c.kind, before: b, after: a, segments: diffWords(b, a) };
  });
}

/** One run of the merged output (indices are half-open ranges). */
export type MergeHunk =
  | { type: "mine"; from: number; to: number }
  | {
      type: "theirs";
      from: number;
      to: number;
      /** The stretch of `mine` (equal to base) that `theirs` replaces. */
      mine: { from: number; to: number };
    }
  | {
      type: "conflict";
      mine: { from: number; to: number };
      theirs: { from: number; to: number };
    };

/**
 * Three-way block merge. Where only one side changed a stretch of `base`,
 * that side wins; where both changed it differently, a conflict keeps both.
 * Hunks are in output order and cover `mine` completely.
 */
export function mergeBlockLists<T>(
  base: readonly T[],
  mine: readonly T[],
  theirs: readonly T[],
  eq: (x: T, y: T) => boolean,
): MergeHunk[] {
  const toMine = new Map(lcsPairs(base, mine, eq));
  const toTheirs = new Map(lcsPairs(base, theirs, eq));
  const hunks: MergeHunk[] = [];
  const same = (
    x: readonly T[],
    x0: number,
    x1: number,
    y: readonly T[],
    y0: number,
    y1: number,
  ) => {
    if (x1 - x0 !== y1 - y0) return false;
    for (let k = 0; k < x1 - x0; k++)
      if (!eq(x[x0 + k], y[y0 + k])) return false;
    return true;
  };
  let b = 0;
  let m = 0;
  let t = 0;
  const chunk = (b1: number, m1: number, t1: number) => {
    const mineSame = same(base, b, b1, mine, m, m1);
    const theirsSame = same(base, b, b1, theirs, t, t1);
    const len = b1 - b;
    if (
      !mineSame &&
      !theirsSame &&
      len > 1 &&
      m1 - m === len &&
      t1 - t === len
    ) {
      // Both sides edited blocks in place: merge block by block, so only the
      // blocks both touched conflict.
      const [b0, m0, t0] = [b, m, t];
      for (let k = 0; k < len; k++) {
        b = b0 + k;
        m = m0 + k;
        t = t0 + k;
        chunk(b + 1, m + 1, t + 1);
      }
      b = b0;
      m = m0;
      t = t0;
      return;
    }
    if (!mineSame && !theirsSame && !same(mine, m, m1, theirs, t, t1)) {
      hunks.push({
        type: "conflict",
        mine: { from: m, to: m1 },
        theirs: { from: t, to: t1 },
      });
    } else if (mineSame && !theirsSame) {
      hunks.push({
        type: "theirs",
        from: t,
        to: t1,
        mine: { from: m, to: m1 },
      });
    } else if (m1 > m) {
      hunks.push({ type: "mine", from: m, to: m1 });
    }
  };
  for (let i = 0; i < base.length; i++) {
    const mi = toMine.get(i);
    const ti = toTheirs.get(i);
    if (mi === undefined || ti === undefined) continue;
    if (mi < m || ti < t) continue;
    chunk(i, mi, ti);
    hunks.push({ type: "mine", from: mi, to: mi + 1 });
    b = i + 1;
    m = mi + 1;
    t = ti + 1;
  }
  chunk(base.length, mine.length, theirs.length);
  return hunks;
}
