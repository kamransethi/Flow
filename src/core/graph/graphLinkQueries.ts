import { getAll, type SqlJsDatabase } from "./sqlEngine";
import type { LinkRow } from "./graphJsonCodec";
import type { WikilinkRecord } from "./linkHealth";

export interface OutgoingLinkRecord {
  targetTitle: string;
  rawTarget: string;
  linkType: "wikilink" | "markdown";
  fragment?: string;
  alias?: string;
  embedded?: boolean;
  lineNumber: number;
  context: string;
  targetPath: string | null;
}

/** Outgoing links of one document, with resolved paths where known. */
export function queryOutgoingLinks(
  sql: SqlJsDatabase,
  docPath: string,
): OutgoingLinkRecord[] {
  return getAll<LinkRow & { resolved_path: string | null }>(
    sql,
    `SELECT links.*, tgt.path as resolved_path
     FROM links JOIN documents src ON links.source_id = src.id
     LEFT JOIN documents tgt ON links.resolved_id = tgt.id
     WHERE src.path = ?
     ORDER BY links.id ASC`,
    [docPath],
  ).map((l) => ({
    targetTitle: l.target_title,
    rawTarget: l.raw_target,
    linkType: l.link_type,
    ...(l.fragment ? { fragment: l.fragment } : {}),
    ...(l.alias ? { alias: l.alias } : {}),
    ...(l.embedded ? { embedded: true } : {}),
    lineNumber: l.line_number,
    context: l.context,
    targetPath: l.resolved_path,
  }));
}

export function queryAllMarkdownLinks(sql: SqlJsDatabase): Array<{
  sourcePath: string;
  rawTarget: string;
  lineNumber: number;
  context: string;
}> {
  return getAll<LinkRow & { source_path: string }>(
    sql,
    `SELECT links.*, src.path as source_path
     FROM links JOIN documents src ON links.source_id = src.id
     WHERE links.link_type = 'markdown'
     ORDER BY src.path ASC, links.line_number ASC`,
  ).map((l) => ({
    sourcePath: l.source_path,
    rawTarget: l.raw_target,
    lineNumber: l.line_number,
    context: l.context,
  }));
}

/** Every wikilink with the note it resolved to (null when unresolved). */
export function queryAllWikilinks(sql: SqlJsDatabase): WikilinkRecord[] {
  return getAll<{
    target_title: string;
    fragment?: string;
    alias?: string;
    embedded?: number;
    line_number: number;
    context: string;
    source_path: string;
    resolved_path: string | null;
  }>(
    sql,
    `SELECT links.target_title, links.fragment, links.alias, links.embedded,
            links.line_number, links.context,
            src.path AS source_path, tgt.path AS resolved_path
     FROM links JOIN documents src ON links.source_id = src.id
     LEFT JOIN documents tgt ON links.resolved_id = tgt.id
     WHERE links.link_type = 'wikilink'
     ORDER BY src.path ASC, links.line_number ASC`,
  ).map((l) => ({
    sourcePath: l.source_path,
    target: l.target_title,
    ...(l.fragment ? { fragment: l.fragment } : {}),
    ...(l.alias ? { alias: l.alias } : {}),
    ...(l.embedded ? { embedded: true } : {}),
    lineNumber: l.line_number,
    context: l.context,
    resolvedPath: l.resolved_path,
  }));
}
