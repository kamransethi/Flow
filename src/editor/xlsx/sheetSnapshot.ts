/** Builds the compact sheet snapshot from the live Knowledge Graph index. */
import * as fs from "fs";
import * as path from "path";
import type { GraphDatabase } from "../../core/graph/database";
import {
  getAllDocumentsWithMeta,
  getAllTypedPropertiesByDocId,
  getLinkCountByDocId,
} from "../../core/graph/sheetStore";
import type { GraphPropertyValue } from "../../shared/propertyTypes";
import type {
  SheetRow,
  SheetSnapshot,
} from "../../shared/payloads/sheetPayloads";
import { buildSheetColumns, normalizeIdentity } from "../../shared/sheetModel";

function isMarkdownNote(relPath: string): boolean {
  const lower = relPath.toLowerCase();
  return lower.endsWith(".md") || lower.endsWith(".markdown");
}

export function readSheetRows(
  db: GraphDatabase,
  workspacePath: string,
  includeMtime = true,
): SheetRow[] {
  const docs = getAllDocumentsWithMeta(db).filter((doc) =>
    isMarkdownNote(doc.path),
  );
  const typedByDoc = getAllTypedPropertiesByDocId(db);
  const linkCounts = getLinkCountByDocId(db);
  return docs.map((doc) => {
    const values: Record<string, GraphPropertyValue> = {};
    for (const [key, record] of Object.entries(typedByDoc.get(doc.id) ?? {})) {
      values[key] = record.value;
    }
    let mtimeMs = 0;
    if (includeMtime) {
      try {
        mtimeMs = fs.statSync(path.join(workspacePath, doc.path)).mtimeMs;
      } catch {
        mtimeMs = 0;
      }
    }
    return {
      path: doc.path,
      title: doc.title || path.basename(doc.path, path.extname(doc.path)),
      mtimeMs,
      values,
      linkCount: linkCounts.get(doc.id) ?? 0,
    };
  });
}

export function buildSheetSnapshotFromGraph(
  db: GraphDatabase | null,
  workspacePath: string,
  identityRaw: string,
): SheetSnapshot {
  if (!db) {
    return {
      columns: buildSheetColumns([]),
      rows: [],
      me: null,
      generatedAt: new Date().toISOString(),
      error:
        "Flow Sheets needs the workspace knowledge-graph index. Open a workspace folder and try reloading.",
    };
  }
  const rows = readSheetRows(db, workspacePath);
  const me = normalizeIdentity(identityRaw) || null;
  return {
    columns: buildSheetColumns(rows),
    rows,
    me,
    generatedAt: new Date().toISOString(),
  };
}
