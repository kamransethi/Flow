/**
 * Settings search: a pure index builder and matcher, no DOM or React.
 *
 * Every token of the query must match somewhere in an entry; an entry scores
 * the best field each token hits (label above key above keywords above section
 * above description), so a label hit outranks a mention in prose.
 */

import {
  MORE_SETTINGS,
  MORE_SETTINGS_TITLE,
  type MoreSettingDef,
} from "./moreSettings";
import type { PageDef } from "./settingsPageTypes";

export type MarkRange = [start: number, end: number];

export interface SettingSearchEntry {
  id: string;
  kind: "setting" | "page";
  /** Setting key without prefix; empty for a page entry. */
  key: string;
  pageId: string;
  pageLabel: string;
  section: string;
  label: string;
  description: string;
  keywords: string[];
  /** Changed in the native VS Code editor, not in this panel. */
  native: boolean;
}

export interface SettingSearchResult {
  entry: SettingSearchEntry;
  score: number;
  labelMarks: MarkRange[];
  descriptionMarks: MarkRange[];
}

export interface SettingSearchGroup {
  pageId: string;
  pageLabel: string;
  results: SettingSearchResult[];
}

const KEY_PREFIX = "flow.";
const DEFAULT_LIMIT = 60;

export function buildSettingsSearchIndex(
  pages: PageDef[],
  more: MoreSettingDef[] = MORE_SETTINGS,
): SettingSearchEntry[] {
  const entries: SettingSearchEntry[] = [];
  for (const page of pages) {
    entries.push({
      id: `${page.id}:`,
      kind: "page",
      key: "",
      pageId: page.id,
      pageLabel: page.label,
      section: "",
      label: page.title,
      description: page.description,
      keywords: [page.label, ...(page.keywords ?? [])],
      native: false,
    });
    for (const group of page.groups) {
      for (const item of group.items) {
        entries.push({
          id: `${page.id}:${item.key}`,
          kind: "setting",
          key: item.key,
          pageId: page.id,
          pageLabel: page.label,
          section: group.title,
          label: item.label,
          description: item.description,
          keywords: item.keywords ?? [],
          native: false,
        });
      }
    }
    for (const extra of page.extraEntries ?? []) {
      entries.push({
        id: `${page.id}:${extra.key}`,
        kind: "setting",
        key: extra.key,
        pageId: page.id,
        pageLabel: page.label,
        section: extra.section,
        label: extra.label,
        description: extra.description,
        keywords: extra.keywords ?? [],
        native: false,
      });
    }
  }
  const labels = new Map(pages.map((page) => [page.id, page.label]));
  for (const item of more) {
    entries.push({
      id: `${item.pageId}:${item.key}`,
      kind: "setting",
      key: item.key,
      pageId: item.pageId,
      pageLabel: labels.get(item.pageId) ?? item.pageId,
      section: `${MORE_SETTINGS_TITLE} / ${item.section}`,
      label: item.label,
      description: item.description,
      keywords: item.keywords ?? [],
      native: true,
    });
  }
  return entries;
}

export function tokenizeQuery(query: string): string[] {
  return query
    .toLowerCase()
    .split(/\s+/)
    .map((token) =>
      token.startsWith(KEY_PREFIX) ? token.slice(KEY_PREFIX.length) : token,
    )
    .filter(Boolean);
}

function includesAt(haystack: string, token: string): number {
  return haystack.indexOf(token);
}

function labelScore(label: string, token: string): number {
  if (label === token) return 100;
  const at = includesAt(label, token);
  if (at === 0) return 80;
  if (at > 0 && /[\s\-_./(]/.test(label.charAt(at - 1))) return 60;
  return at > 0 ? 45 : 0;
}

function keyScore(key: string, token: string): number {
  if (!key) return 0;
  if (key === token) return 70;
  const at = includesAt(key, token);
  if (at === 0) return 40;
  if (at > 0 && key.charAt(at - 1) === ".") return 40;
  return at > 0 ? 30 : 0;
}

function keywordScore(keywords: string[], token: string): number {
  let best = 0;
  for (const keyword of keywords) {
    const k = keyword.toLowerCase();
    if (k === token || k.startsWith(token)) best = Math.max(best, 35);
    else if (k.includes(token)) best = Math.max(best, 20);
  }
  return best;
}

function tokenScore(entry: SettingSearchEntry, token: string): number {
  const scores = [
    labelScore(entry.label.toLowerCase(), token),
    keyScore(entry.key.toLowerCase(), token),
    keywordScore(entry.keywords, token),
    entry.section.toLowerCase().includes(token) ? 15 : 0,
    entry.pageLabel.toLowerCase().includes(token) ? 10 : 0,
    entry.description.toLowerCase().includes(token) ? 8 : 0,
  ];
  return Math.max(...scores);
}

function markRanges(text: string, tokens: string[]): MarkRange[] {
  const lower = text.toLowerCase();
  const ranges: MarkRange[] = [];
  for (const token of tokens) {
    const start = lower.indexOf(token);
    if (start >= 0) ranges.push([start, start + token.length]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: MarkRange[] = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([range[0], range[1]]);
  }
  return merged;
}

export function searchSettings(
  index: SettingSearchEntry[],
  query: string,
  limit: number = DEFAULT_LIMIT,
): SettingSearchResult[] {
  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) return [];

  const scored: Array<SettingSearchResult & { order: number }> = [];
  index.forEach((entry, order) => {
    let total = 0;
    for (const token of tokens) {
      const score = tokenScore(entry, token);
      if (score === 0) return;
      total += score;
    }
    // A setting beats the page that contains it when both match equally.
    if (entry.kind === "setting") total += 1;
    scored.push({
      entry,
      score: total,
      labelMarks: markRanges(entry.label, tokens),
      descriptionMarks: markRanges(entry.description, tokens),
      order,
    });
  });

  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.slice(0, limit).map(({ order: _order, ...result }) => result);
}

/** Groups results by page, in page order; inside a page, best match first. */
export function groupResultsByPage(
  results: SettingSearchResult[],
  pages: PageDef[],
): SettingSearchGroup[] {
  const groups: SettingSearchGroup[] = [];
  for (const page of pages) {
    const inPage = results.filter((r) => r.entry.pageId === page.id);
    if (inPage.length > 0) {
      groups.push({ pageId: page.id, pageLabel: page.label, results: inPage });
    }
  }
  return groups;
}

export interface TextSegment {
  text: string;
  mark: boolean;
}

/** Splits `text` at the (sorted, non-overlapping) ranges for highlighting. */
export function splitByMarks(text: string, ranges: MarkRange[]): TextSegment[] {
  const segments: TextSegment[] = [];
  let cursor = 0;
  for (const [start, end] of ranges) {
    if (start > cursor) {
      segments.push({ text: text.slice(cursor, start), mark: false });
    }
    segments.push({ text: text.slice(start, end), mark: true });
    cursor = end;
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), mark: false });
  }
  return segments;
}

/** Page that owns a setting key, for deep links that name only an anchor. */
export function pageForSettingKey(
  index: SettingSearchEntry[],
  key: string,
): string | undefined {
  return index.find((entry) => entry.kind === "setting" && entry.key === key)
    ?.pageId;
}
