/**
 * Typed-property and property-key store queries (spec 231). Kept outside
 * database.ts so the main GraphDatabase module stays within its line budget.
 */
import { parseAliasesJson } from "./graphJsonCodec";
import { getAll, run, type SqlJsDatabase } from "./sqlEngine";
import type {
  GraphPropertyKind,
  GraphPropertyRecord,
  GraphPropertyValue,
} from "../../shared/propertyTypes";

interface SheetStoreDb {
  getSqlForCore(): SqlJsDatabase;
}

function sqlOf(db: SheetStoreDb): SqlJsDatabase {
  return db.getSqlForCore();
}

export function insertPropertyRow(
  sql: SqlJsDatabase,
  docId: number,
  key: string,
  value: string,
  raw: string,
  kind: string,
  typedValue: unknown,
): void {
  run(
    sql,
    `INSERT INTO properties (doc_id, key, value, raw, kind, typed_json)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [docId, key, value, raw, kind, JSON.stringify(typedValue ?? null)],
  );
}

export function queryPropertiesForDocument(
  sql: SqlJsDatabase,
  relativePath: string,
): Array<{ key: string; value: string }> {
  return getAll<{ key: string; value: string }>(
    sql,
    `SELECT properties.key as key, properties.value as value
     FROM properties JOIN documents ON properties.doc_id = documents.id
     WHERE documents.path = ?`,
    [relativePath],
  );
}

function parseTypedJson(raw: string): GraphPropertyValue {
  try {
    return JSON.parse(raw) as GraphPropertyValue;
  } catch {
    return null;
  }
}

export function setDocumentParseMeta(
  db: SheetStoreDb,
  docId: number,
  legacyProperties: boolean,
  frontmatterParse: "ok" | "unparseable",
): void {
  run(
    sqlOf(db),
    "UPDATE documents SET legacy_properties = ?, frontmatter_parse = ? WHERE id = ?",
    [legacyProperties ? 1 : 0, frontmatterParse, docId],
  );
}

export function getTypedPropertiesForDocument(
  db: SheetStoreDb,
  relativePath: string,
): Record<string, GraphPropertyRecord> {
  const sql = sqlOf(db);
  const rows = getAll<{
    key: string;
    raw: string;
    kind: GraphPropertyKind;
    typed_json: string;
  }>(
    sql,
    `SELECT properties.key, properties.raw, properties.kind, properties.typed_json
     FROM properties JOIN documents ON properties.doc_id = documents.id
     WHERE documents.path = ?`,
    [relativePath],
  );
  const out: Record<string, GraphPropertyRecord> = {};
  for (const row of rows) {
    out[row.key] = {
      raw: row.raw,
      kind: row.kind,
      value: parseTypedJson(row.typed_json),
    };
  }
  return out;
}

export function getAllTypedPropertiesByDocId(
  db: SheetStoreDb,
): Map<number, Record<string, GraphPropertyRecord>> {
  const rows = getAll<{
    doc_id: number;
    key: string;
    raw: string;
    kind: GraphPropertyKind;
    typed_json: string;
  }>(sqlOf(db), "SELECT doc_id, key, raw, kind, typed_json FROM properties");
  const out = new Map<number, Record<string, GraphPropertyRecord>>();
  for (const row of rows) {
    let props = out.get(row.doc_id);
    if (!props) {
      props = {};
      out.set(row.doc_id, props);
    }
    props[row.key] = {
      raw: row.raw,
      kind: row.kind,
      value: parseTypedJson(row.typed_json),
    };
  }
  return out;
}

export function getLinkCountByDocId(db: SheetStoreDb): Map<number, number> {
  const sql = sqlOf(db);
  const out = new Map<number, number>();
  for (const row of getAll<{ source_id: number; c: number }>(
    sql,
    "SELECT source_id, COUNT(*) as c FROM links GROUP BY source_id",
  )) {
    out.set(row.source_id, (out.get(row.source_id) ?? 0) + row.c);
  }
  for (const row of getAll<{ resolved_id: number; c: number }>(
    sql,
    "SELECT resolved_id, COUNT(*) as c FROM links WHERE resolved_id IS NOT NULL GROUP BY resolved_id",
  )) {
    out.set(row.resolved_id, (out.get(row.resolved_id) ?? 0) + row.c);
  }
  return out;
}

export function getLinksByPropertyKey(
  db: SheetStoreDb,
  propertyKey: string,
  resolvedPath?: string,
): Array<{
  sourcePath: string;
  targetTitle: string;
  resolvedPath: string | null;
  lineNumber: number;
  context: string;
}> {
  const params: string[] = [propertyKey.toLowerCase()];
  let filter = "l.property_key = ?";
  if (resolvedPath !== undefined) {
    filter += " AND tgt.path = ?";
    params.push(resolvedPath);
  }
  return getAll<{
    source_path: string;
    target_title: string;
    resolved_path: string | null;
    line_number: number;
    context: string;
  }>(
    sqlOf(db),
    `SELECT src.path as source_path, l.target_title, tgt.path as resolved_path,
            l.line_number, l.context
     FROM links l
     JOIN documents src ON src.id = l.source_id
     LEFT JOIN documents tgt ON tgt.id = l.resolved_id
     WHERE ${filter}
     ORDER BY src.path ASC, l.line_number ASC`,
    params,
  ).map((r) => ({
    sourcePath: r.source_path,
    targetTitle: r.target_title,
    resolvedPath: r.resolved_path,
    lineNumber: r.line_number,
    context: r.context,
  }));
}

export function getAllDocumentsWithMeta(db: SheetStoreDb): Array<{
  id: number;
  path: string;
  title: string;
  aliases: string[];
  legacyProperties: boolean;
  frontmatterParse: "ok" | "unparseable";
}> {
  return getAll<{
    id: number;
    path: string;
    title: string;
    aliases: string;
    legacy_properties: number;
    frontmatter_parse: string;
  }>(
    sqlOf(db),
    "SELECT id, path, title, aliases, legacy_properties, frontmatter_parse FROM documents ORDER BY path ASC",
  ).map((d) => ({
    id: d.id,
    path: d.path,
    title: d.title,
    aliases: parseAliasesJson(d.aliases),
    legacyProperties: d.legacy_properties === 1,
    frontmatterParse:
      d.frontmatter_parse === "unparseable" ? "unparseable" : "ok",
  }));
}
