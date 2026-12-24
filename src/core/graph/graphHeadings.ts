/**
 * The `headings` table (spec 172 B1.5): Markdown headings the indexer stores
 * so [[note#section]] suggestions, link labels and Link Guardian's anchor
 * check work without full-text bodies. `documents.headings_stored` tells
 * "no headings" (1, zero rows) from "unknown" (0: non-Markdown, or loaded
 * from a graph.json written before headings were stored).
 */

import {
  extractHeadings,
  headingsFromStored,
  type HeadingInfo,
  type StoredHeading,
} from "../../shared/headingUtils";
import { run, getRow, getAll, type SqlJsDatabase } from "./sqlEngine";

/** Replace a document's headings; `undefined` marks them unknown. */
export function replaceStoredHeadings(
  sql: SqlJsDatabase,
  docId: number,
  headings: readonly StoredHeading[] | undefined,
): void {
  run(sql, "DELETE FROM headings WHERE doc_id = ?", [docId]);
  run(sql, "UPDATE documents SET headings_stored = ? WHERE id = ?", [
    headings ? 1 : 0,
    docId,
  ]);
  for (const h of headings ?? []) {
    run(
      sql,
      "INSERT INTO headings (doc_id, level, text, slug, line) VALUES (?, ?, ?, ?, ?)",
      [docId, h.level, h.text, h.slug, h.line],
    );
  }
}

/** Every document's stored headings by document id, in document order;
 * documents whose headings are unknown are absent. */
export function allStoredHeadings(
  sql: SqlJsDatabase,
): Map<number, StoredHeading[]> {
  const byDoc = new Map<number, StoredHeading[]>();
  for (const d of getAll<{ id: number }>(
    sql,
    "SELECT id FROM documents WHERE headings_stored = 1",
  )) {
    byDoc.set(d.id, []);
  }
  for (const h of getAll<StoredHeading & { doc_id: number }>(
    sql,
    "SELECT doc_id, level, text, slug, line FROM headings ORDER BY doc_id, line",
  )) {
    byDoc
      .get(h.doc_id)
      ?.push({ level: h.level, text: h.text, slug: h.slug, line: h.line });
  }
  return byDoc;
}

/** A document's stored headings, or undefined when they are unknown. */
export function readStoredHeadings(
  sql: SqlJsDatabase,
  relPath: string,
): HeadingInfo[] | undefined {
  const doc = getRow<{ id: number; headings_stored: number }>(
    sql,
    "SELECT id, headings_stored FROM documents WHERE path = ?",
    [relPath],
  );
  if (!doc?.headings_stored) return undefined;
  return headingsFromStored(
    getAll<StoredHeading>(
      sql,
      "SELECT level, text, slug, line FROM headings WHERE doc_id = ? ORDER BY line",
      [doc.id],
    ),
  );
}

/** A section as [[note#section]] suggestions list it. */
export interface SectionHeading {
  label: string;
  level: number;
}

/** Suggestion entries from the stored headings, else the indexed body. */
export function sectionHeadings(
  stored: readonly HeadingInfo[] | undefined,
  body: string | undefined,
): SectionHeading[] {
  const headings = stored ?? (body ? extractHeadings(body) : []);
  return headings.map((h) => ({ label: h.text, level: h.level }));
}
