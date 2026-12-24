import type { BacklinkEntry } from "./engineTypes";
import { getAll, type SqlJsDatabase } from "./sqlEngine";

/** Unlinked mentions for a note: indexed bodies naming its title without a link. */
export function queryUnlinkedReferences(
  sql: SqlJsDatabase,
  entries: () => IterableIterator<[string, { body: string }]>,
  docPath: string,
): BacklinkEntry[] {
  const doc = getAll<{ id: number; title: string }>(
    sql,
    "SELECT id, title FROM documents WHERE path = ?",
    [docPath],
  )[0];
  if (!doc?.title) return [];
  const tL = doc.title.toLowerCase().trim();
  if (!tL) return [];

  const linkedRows = getAll<{ path: string }>(
    sql,
    `SELECT DISTINCT src.path as path
     FROM links JOIN documents src ON links.source_id = src.id
     WHERE src.path != ? AND (links.resolved_id = ? OR LOWER(links.target_title) = ?)`,
    [docPath, doc.id, tL],
  );
  const linked = new Set(linkedRows.map((r) => r.path));
  const titleByPath = new Map(
    getAll<{ path: string; title: string }>(
      sql,
      "SELECT path, title FROM documents",
    ).map((r) => [r.path, r.title]),
  );

  const results: BacklinkEntry[] = [];
  for (const [relPath, fts] of entries()) {
    if (relPath === docPath || linked.has(relPath)) continue;
    const at = fts.body.toLowerCase().indexOf(tL);
    if (at !== -1) {
      const title = titleByPath.get(relPath);
      if (title !== undefined) {
        const before = fts.body.slice(0, at);
        const lineNumber = before.split("\n").length;
        const lineStart = before.lastIndexOf("\n") + 1;
        const lineText = fts.body.slice(lineStart).split("\n")[0]?.trim() ?? "";
        results.push({
          sourcePath: relPath,
          sourceTitle: title,
          context: lineText.slice(0, 160),
          lineNumber,
          rawTarget: "",
          linkType: "wikilink",
        });
      }
    }
    if (results.length >= 50) break;
  }
  return results;
}
