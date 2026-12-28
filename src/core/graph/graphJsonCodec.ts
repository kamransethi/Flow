/**
 * graph.json / search.json <-> the live sql.js store, for GraphDatabase.
 *
 * Moved verbatim out of database.ts: the bytes written are unchanged. The
 * persisted types live in the shared graph core (src/core/graph/types.ts,
 * ADR 0003); this module is the host-side writer and importer.
 */

import * as fs from "fs";
import type {
  GraphAmbiguousLink,
  GraphBrokenLink,
  GraphSnapshot,
  SearchSnapshot,
} from "./types";
import { run, getRow, getAll, type SqlJsDatabase } from "./sqlEngine";
import { foldTags } from "./tags";
import { isFullTextPath } from "./graphFileTypes";
import { allStoredHeadings, replaceStoredHeadings } from "./graphHeadings";
import type {
  GraphPropertyKind,
  GraphPropertyRecord,
  GraphPropertyValue,
} from "../../shared/propertyTypes";

/**
 * Increment this whenever the link-normalisation logic changes in a way that
 * requires all stored targetTitle / resolvedPath values to be rebuilt.
 *
 * On load, if the persisted version < GRAPH_SCHEMA_VERSION, importGraphSnapshot
 * zeroes every document's indexedAt and hash so fullIndex's mtime/hash fast-
 * path skips are bypassed and every file is re-parsed from disk.
 *
 * History:
 *   v3 — initial JSON storage (normalizeMarkdownLinkTarget stripped ./ to bare stem)
 *   v4 — normalizeMarkdownLinkTarget resolves ./foo.md and ../foo.md to vault-relative paths
 *   v5 — bare filenames with extension (spec.md, plan.md) now also resolved relative to source
 *   v7 — parseMarkdownFile decodes literal HTML entities (e.g. "&amp;") in titles
 *   v8 — wikilink targets keep their folder path; links resolve with the shared
 *        note-resolution rule (src/shared/noteResolution.ts); broken links
 *        carry a reason; tags carry their source (ADR 0003)
 *   v9 — links written inside code spans, fences and HTML comments are no
 *        longer indexed, and `a_(b).md` keeps its parenthesis; caches built
 *        before still hold those phantom links
 *   v10 — documents store frontmatter aliases; wikilink rows store their
 *        `#heading`/`#^block` fragment, display alias and embed flag
 *   v12 — typed properties (raw/kind/value) plus malformed-frontmatter marker,
 *        and `links.property_key` provenance with a property-key index
 *
 * Note: switching the in-process engine to sql.js (docs/adr/0003) did not bump
 * this version — link normalisation/ranking semantics are unchanged, and the
 * on-disk graph.json/search.json format is byte-for-byte identical.
 */
export const GRAPH_SCHEMA_VERSION = 12;

// ── Row shapes returned by sql.js ────────────────────────────────────────────

export interface DocRow {
  id: number;
  path: string;
  title: string;
  hash: string;
  indexed_at: number;
  aliases?: string;
  legacy_properties?: number;
  frontmatter_parse?: string;
}

export interface LinkRow {
  id: number;
  source_id: number;
  target_title: string;
  raw_target: string;
  link_type: "wikilink" | "markdown";
  fragment?: string;
  alias?: string;
  embedded?: number;
  line_number: number;
  context: string;
  resolved_id: number | null;
  property_key?: string;
}

function parseTypedJson(raw: string): GraphPropertyValue {
  try {
    return JSON.parse(raw) as GraphPropertyValue;
  } catch {
    return null;
  }
}

function legacyValueString(value: unknown): string {
  if (typeof value === "string") return value;
  if (
    value === null ||
    value === undefined ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return String(value ?? "");
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/** Parse a doc row's JSON alias list defensively. */
export function parseAliasesJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === "string" && !!v.trim())
      : [];
  } catch {
    return [];
  }
}

export function stemOf(relPath: string): string {
  const lp = relPath.toLowerCase();
  if (lp.endsWith(".markdown")) return lp.slice(0, -9);
  if (lp.endsWith(".md")) return lp.slice(0, -3);
  return lp;
}

export function basenameOf(relPath: string): string {
  const stem = stemOf(relPath);
  const slash = stem.lastIndexOf("/");
  return slash >= 0 ? stem.slice(slash + 1) : stem;
}

export function countDocuments(sql: SqlJsDatabase): number {
  return getRow<{ c: number }>(sql, "SELECT COUNT(*) as c FROM documents")!.c;
}

export function importGraphSnapshot(
  sql: SqlJsDatabase,
  json: GraphSnapshot,
): void {
  const docEntries = Object.entries(json.documents ?? {});

  // If the persisted schema version is older than the current normalisation
  // schema, zero out every document's indexedAt and hash.  fullIndex() will
  // then bypass its mtime/hash fast-path skips and re-parse every file from
  // disk with the up-to-date normaliseMarkdownLinkTarget logic.
  const persistedVersion = (json.meta as { version?: number })?.version ?? 0;
  const needsFullReparse = persistedVersion < GRAPH_SCHEMA_VERSION;

  // Pass 1: insert all documents so link targets can resolve to real ids.
  const idByPath = new Map<string, number>();
  for (const [docPath, data] of docEntries) {
    const title = data.title ?? "";
    const hash = needsFullReparse ? "" : (data.hash ?? "");
    const indexedAt = needsFullReparse
      ? 0
      : data.indexed
        ? new Date(data.indexed).getTime()
        : Date.now();
    const typed = data.typedProperties;
    const hasTyped =
      !!typed && typeof typed === "object" && !Array.isArray(typed);
    const legacy = !hasTyped;
    const frontmatterParse =
      data.frontmatterParse === "unparseable" ? "unparseable" : "ok";
    run(
      sql,
      `INSERT INTO documents (path, path_lower, title, title_lower, aliases, stem_lower, basename_lower, hash, indexed_at, legacy_properties, frontmatter_parse)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        docPath,
        docPath.toLowerCase(),
        title,
        title.toLowerCase(),
        JSON.stringify(data.aliases ?? []),
        stemOf(docPath),
        basenameOf(docPath),
        hash,
        indexedAt,
        legacy ? 1 : 0,
        frontmatterParse,
      ],
    );
    const row = getRow<{ id: number }>(sql, "SELECT last_insert_rowid() as id");
    idByPath.set(docPath, row!.id);
    // Graphs written before spec 172 have no headings: left unknown.
    if (Array.isArray(data.headings))
      replaceStoredHeadings(sql, row!.id, data.headings);
    for (const blockId of data.blocks ?? []) {
      run(sql, "INSERT INTO blocks (doc_id, block_id, line) VALUES (?, ?, 0)", [
        row!.id,
        blockId,
      ]);
    }

    for (const t of data.tags ?? []) {
      run(
        sql,
        "INSERT INTO tags (doc_id, tag, tag_lower, source) VALUES (?, ?, ?, ?)",
        [row!.id, t, t.toLowerCase(), data.tagSources?.[t] ?? "inline"],
      );
    }
    if (hasTyped && typed) {
      const compat = data.properties ?? {};
      for (const [key, record] of Object.entries(typed)) {
        const stringValue = compat[key] ?? legacyValueString(record.value);
        run(
          sql,
          "INSERT INTO properties (doc_id, key, value, raw, kind, typed_json) VALUES (?, ?, ?, ?, ?, ?)",
          [
            row!.id,
            key,
            stringValue,
            record.raw ?? stringValue,
            record.kind ?? "string",
            JSON.stringify(record.value ?? null),
          ],
        );
      }
      for (const [key, value] of Object.entries(compat)) {
        if (Object.prototype.hasOwnProperty.call(typed, key)) continue;
        run(
          sql,
          "INSERT INTO properties (doc_id, key, value, raw, kind, typed_json) VALUES (?, ?, ?, ?, ?, ?)",
          [row!.id, key, value, value, "legacy", JSON.stringify(value)],
        );
      }
    } else {
      for (const [key, value] of Object.entries(data.properties ?? {})) {
        run(
          sql,
          "INSERT INTO properties (doc_id, key, value, raw, kind, typed_json) VALUES (?, ?, ?, ?, ?, ?)",
          [row!.id, key, value, value, "legacy", JSON.stringify(value)],
        );
      }
    }
  }

  // Pass 2: insert links, resolving `to` against the id map we just built
  // (falls back to unresolved/null — resolveLinks() will retry it).
  for (const [docPath, data] of docEntries) {
    const sourceId = idByPath.get(docPath);
    if (sourceId === undefined) continue;
    for (const l of data.outgoing ?? []) {
      const resolvedId = l.to !== null ? (idByPath.get(l.to) ?? null) : null;
      run(
        sql,
        `INSERT INTO links (source_id, target_title, raw_target, link_type, fragment, alias, embedded, line_number, context, resolved_id, property_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          sourceId,
          l.target,
          l.rawTarget ?? l.target,
          l.linkType ?? "wikilink",
          l.fragment ?? "",
          l.alias ?? "",
          l.embedded ? 1 : 0,
          l.line,
          l.text,
          resolvedId,
          l.propertyKey ?? "",
        ],
      );
    }
  }
}

/**
 * Link health for the snapshot (linkGuardian/linkHealth.ts): when given, it
 * is THE broken/ambiguous list written to graph.json — the definition the
 * status bar and Link Guardian use too. Without it (no workspace on disk,
 * tests of the codec alone) every link with no indexed target is listed.
 */
export interface SnapshotLinkHealth {
  /** `legacy-slug` entries are Link Guardian suggestions; they are dropped. */
  broken: Array<
    Omit<Required<GraphBrokenLink>, "reason"> & {
      reason: GraphBrokenLink["reason"] | "legacy-slug";
    }
  >;
  ambiguous: GraphAmbiguousLink[];
}

export function computeGraphSnapshot(
  sql: SqlJsDatabase,
  workspacePath: string,
  health?: SnapshotLinkHealth,
  linkGuardianIgnore?: string,
): GraphSnapshot {
  const docs: GraphSnapshot["documents"] = {};
  const tagIndex: Record<string, string[]> = {};
  const tagsBySpelling: Record<string, string[]> = {};
  const brokenLinks: GraphSnapshot["brokenLinks"] = [];

  const docRows = getAll<DocRow>(
    sql,
    "SELECT id, path, title, hash, indexed_at, aliases, legacy_properties, frontmatter_parse FROM documents",
  );
  const pathById = new Map(docRows.map((d) => [d.id, d.path]));
  const headingsByDocId = allStoredHeadings(sql);
  const blocksByDocId = new Map<number, string[]>();
  for (const row of getAll<{ doc_id: number; block_id: string }>(
    sql,
    "SELECT doc_id, block_id FROM blocks ORDER BY doc_id, rowid ASC",
  )) {
    const list = blocksByDocId.get(row.doc_id) ?? [];
    list.push(row.block_id);
    blocksByDocId.set(row.doc_id, list);
  }

  const linkRows = getAll<LinkRow>(
    sql,
    "SELECT id, source_id, target_title, raw_target, link_type, fragment, alias, embedded, line_number, context, resolved_id, property_key FROM links",
  );
  interface OutgoingEntry {
    to: string | null;
    target: string;
    rawTarget: string;
    linkType: "wikilink" | "markdown";
    fragment?: string;
    alias?: string;
    embedded?: boolean;
    propertyKey?: string;
    text: string;
    line: number;
  }
  const outgoingByDocId = new Map<number, OutgoingEntry[]>();
  const incomingMap = new Map<
    string,
    Array<{ from: string; text: string; line: number }>
  >();
  let totalLinks = 0;
  for (const l of linkRows) {
    const sourcePath = pathById.get(l.source_id);
    if (!sourcePath) continue;
    const resolvedPath =
      l.resolved_id != null ? (pathById.get(l.resolved_id) ?? null) : null;
    if (!outgoingByDocId.has(l.source_id)) outgoingByDocId.set(l.source_id, []);
    outgoingByDocId.get(l.source_id)!.push({
      to: resolvedPath,
      target: l.target_title,
      rawTarget: l.raw_target,
      linkType: l.link_type,
      ...(l.fragment ? { fragment: l.fragment } : {}),
      ...(l.alias ? { alias: l.alias } : {}),
      ...(l.embedded ? { embedded: true } : {}),
      ...(l.property_key ? { propertyKey: l.property_key } : {}),
      text: l.context,
      line: l.line_number,
    });
    totalLinks++;
    if (resolvedPath) {
      if (!incomingMap.has(resolvedPath)) incomingMap.set(resolvedPath, []);
      incomingMap.get(resolvedPath)!.push({
        from: sourcePath,
        text: l.context,
        line: l.line_number,
      });
    } else {
      brokenLinks.push({
        from: sourcePath,
        target: l.target_title,
        line: l.line_number,
        text: l.context,
      });
    }
  }

  const tagRows = getAll<{
    doc_id: number;
    tag: string;
    source: "inline" | "frontmatter";
  }>(sql, "SELECT doc_id, tag, source FROM tags");
  const tagsByDocId = new Map<number, string[]>();
  const tagSourcesByDocId = new Map<
    number,
    Record<string, "inline" | "frontmatter">
  >();
  for (const t of tagRows) {
    if (!tagsByDocId.has(t.doc_id)) tagsByDocId.set(t.doc_id, []);
    const arr = tagsByDocId.get(t.doc_id)!;
    if (!arr.includes(t.tag)) arr.push(t.tag);
    // A tag declared in frontmatter and also used inline reports frontmatter.
    const sources = tagSourcesByDocId.get(t.doc_id) ?? {};
    if (sources[t.tag] !== "frontmatter") sources[t.tag] = t.source;
    tagSourcesByDocId.set(t.doc_id, sources);
  }

  const propRows = getAll<{
    doc_id: number;
    key: string;
    value: string;
    raw: string;
    kind: GraphPropertyKind;
    typed_json: string;
  }>(sql, "SELECT doc_id, key, value, raw, kind, typed_json FROM properties");
  const propsByDocId = new Map<number, Record<string, string>>();
  const typedByDocId = new Map<number, Record<string, GraphPropertyRecord>>();
  for (const p of propRows) {
    if (!propsByDocId.has(p.doc_id)) propsByDocId.set(p.doc_id, {});
    propsByDocId.get(p.doc_id)![p.key] = p.value;
    if (p.kind !== "legacy") {
      if (!typedByDocId.has(p.doc_id)) typedByDocId.set(p.doc_id, {});
      typedByDocId.get(p.doc_id)![p.key] = {
        raw: p.raw,
        kind: p.kind,
        value: parseTypedJson(p.typed_json),
      };
    }
  }

  const orphans: string[] = [];
  for (const doc of docRows) {
    const tags = tagsByDocId.get(doc.id) ?? [];
    const properties = propsByDocId.get(doc.id) ?? {};
    const outgoing = outgoingByDocId.get(doc.id) ?? [];
    const incoming = incomingMap.get(doc.path) ?? [];
    for (const t of tags) {
      if (!tagsBySpelling[t]) tagsBySpelling[t] = [];
      tagsBySpelling[t].push(doc.path);
    }
    const hasLinks = outgoing.length > 0 || incoming.length > 0;
    if (!hasLinks && !tags.length) orphans.push(doc.path);
    const aliases = parseAliasesJson(doc.aliases);
    const legacy = doc.legacy_properties === 1;
    const typedProperties = typedByDocId.get(doc.id);
    docs[doc.path] = {
      title: doc.title,
      hash: doc.hash,
      indexed: new Date(doc.indexed_at).toISOString(),
      ...(aliases.length ? { aliases } : {}),
      tags,
      ...(tags.length ? { tagSources: tagSourcesByDocId.get(doc.id) } : {}),
      properties,
      ...(legacy
        ? { legacyProperties: true as const }
        : { typedProperties: typedProperties ?? {} }),
      ...(doc.frontmatter_parse === "unparseable"
        ? { frontmatterParse: "unparseable" as const }
        : {}),
      outgoing,
      incoming,
      ...(headingsByDocId.has(doc.id)
        ? { headings: headingsByDocId.get(doc.id) }
        : {}),
      ...(blocksByDocId.has(doc.id)
        ? { blocks: blocksByDocId.get(doc.id) }
        : {}),
    };
  }

  // Tags are case-insensitive (core/graph/tags.ts): one tagIndex key per tag,
  // in its most common spelling, listing every document in any spelling.
  const folded = foldTags(tagsBySpelling);
  for (const { tag, paths } of folded.values()) tagIndex[tag] = paths;

  const finalBroken = health
    ? health.broken.flatMap(({ from, target, line, text, reason, linkType }) =>
        // A legacy-slug anchor still resolves; it is not a broken link.
        reason === "legacy-slug"
          ? []
          : [{ from, target, line, text, reason, linkType }],
      )
    : brokenLinks;

  return {
    meta: {
      version: GRAPH_SCHEMA_VERSION,
      generator: "Flow",
      workspace: workspacePath,
      generated: new Date().toISOString(),
      documentCount: docRows.length,
      linkCount: totalLinks,
      brokenLinkCount: finalBroken.length,
      tagCount: folded.size,
      orphanCount: orphans.length,
      ...(health ? { ambiguousLinkCount: health.ambiguous.length } : {}),
    },
    documents: docs,
    tagIndex,
    orphans,
    brokenLinks: finalBroken,
    ...(health ? { ambiguousLinks: health.ambiguous } : {}),
    // Lets the MCP write tools respect the same ignore list (spec 155).
    ...(linkGuardianIgnore ? { linkGuardianIgnore } : {}),
  };
}

export function computeSearchSnapshot(
  sql: SqlJsDatabase,
  bodies: Iterable<[string, { body: string }]>,
): SearchSnapshot {
  const documents: SearchSnapshot["documents"] = {};
  for (const [docPath, data] of bodies) {
    const doc = getRow<DocRow>(sql, "SELECT id FROM documents WHERE path = ?", [
      docPath,
    ]);
    const chunks = doc
      ? getAll<{ header_path: string; content: string; token_count: number }>(
          sql,
          "SELECT header_path, content, token_count FROM chunks WHERE doc_id = ?",
          [doc.id],
        )
      : [];
    documents[docPath] = {
      body: data.body,
      chunks: chunks.map((c) => ({
        headerPath: c.header_path,
        content: c.content,
        tokenCount: c.token_count,
      })),
    };
  }
  // v4 (spec 172 B1): text types only, written without indentation.
  return { version: 4, documents };
}

/**
 * Load search.json synchronously (fallback for a save that lands before the
 * background load finished). Throws if the file is unreadable.
 */
export function importSearchSnapshot(
  sql: SqlJsDatabase,
  searchJsonPath: string,
  onBody: (docPath: string, title: string, body: string) => boolean,
): void {
  if (fs.existsSync(searchJsonPath)) {
    const json = JSON.parse(
      fs.readFileSync(searchJsonPath, "utf-8"),
    ) as SearchSnapshot;
    applySearchSnapshot(sql, json, onBody);
  }
}

/** Read search.json without blocking; null when the file doesn't exist. */
export async function readSearchSnapshotAsync(
  searchJsonPath: string,
): Promise<SearchSnapshot | null> {
  let raw: string;
  try {
    raw = await fs.promises.readFile(searchJsonPath, "utf-8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
  return JSON.parse(raw) as SearchSnapshot;
}

/**
 * Hand each indexed document's body to `onBody` and insert its chunks.
 * `onBody` returns false to keep newer in-memory data (the indexer already
 * stored that document), which also skips the document's stale chunks.
 */
export function applySearchSnapshot(
  sql: SqlJsDatabase,
  json: SearchSnapshot,
  onBody: (docPath: string, title: string, body: string) => boolean,
): void {
  for (const [docPath, data] of Object.entries(json.documents ?? {})) {
    // Accepts v3 and v4; v3 files may hold binary (.xlsx) bodies — drop them.
    if (!isFullTextPath(docPath)) continue;
    const doc = getRow<DocRow>(
      sql,
      "SELECT id, title FROM documents WHERE path = ?",
      [docPath],
    );
    if (!doc) continue;
    if (!onBody(docPath, doc.title, data.body ?? "")) continue;
    for (const c of data.chunks ?? []) {
      run(
        sql,
        "INSERT INTO chunks (doc_id, header_path, content, token_count) VALUES (?, ?, ?, ?)",
        [doc.id, c.headerPath, c.content, c.tokenCount],
      );
    }
  }
}
