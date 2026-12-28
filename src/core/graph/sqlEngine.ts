/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * sql.js (WASM SQLite) loader + thin statement helpers.
 *
 * Why sql.js and not `better-sqlite3`: see docs/adr/0003-knowledge-graph-and-search.md.
 * `better-sqlite3` is a native addon that must be rebuilt for every Node ABI —
 * spec 056 tried it, spec 057 reverted it after it broke across VS Code updates.
 * sql.js compiles SQLite to WebAssembly: no native addon, no ABI dependency,
 * identical behaviour across every Node/Electron version VS Code ships.
 *
 * This module is an in-process query engine only — it is never persisted to
 * disk as a `.sqlite` file. GraphDatabase (database.ts) uses it as the live,
 * transactional working representation during a session (replacing ad hoc
 * JS Maps with real foreign keys), then serialises the *result* to
 * graph.json/search.json exactly as before. External readers (the MCP server,
 * AI agents) are unaffected — they still just read graph.json off disk.
 */

import * as fs from "fs";
import * as path from "path";
// Import the Node-targeted build by explicit subpath rather than the bare
// "sql.js" specifier. sql.js's package.json "exports" map picks a "browser"
// build over "default" whenever the resolver is given a "browser" condition —
// which jest-environment-jsdom sets by default for every test file. The
// browser build assumes `TextDecoder`/`fetch` globals and fails under jsdom;
// the explicit dist path always resolves to the fs-based Node build, in both
// Jest and the esbuild (platform: "node") extension bundle.
import initSqlJs from "sql.js/dist/sql-wasm.js";
import type {
  Database as SqlJsDatabase,
  SqlJsStatic,
  BindParams,
} from "sql.js";

export type { SqlJsDatabase, BindParams };

let sqlJsPromise: Promise<SqlJsStatic> | null = null;

/**
 * Resolve the on-disk location of sql-wasm.wasm.
 *
 * In the packaged extension, `scripts/build-extension.js` copies the wasm
 * file next to `dist/extension.js` (same pattern already used for
 * `@resvg/resvg-wasm`). In tests/dev (unbundled), fall back to resolving it
 * from sql.js's own package directory via normal node_modules resolution.
 */
function locateWasm(file: string): string {
  const distCandidate = path.join(__dirname, file);
  if (fs.existsSync(distCandidate)) return distCandidate;
  try {
    return require.resolve(`sql.js/dist/${file}`);
  } catch {
    return distCandidate;
  }
}

/** Load (once per process) and cache the sql.js WASM module. */
export function loadSqlJs(): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    sqlJsPromise = initSqlJs({ locateFile: locateWasm });
  }
  return sqlJsPromise;
}

/** Execute a mutation (INSERT/UPDATE/DELETE) with no result rows. */
export function run(db: SqlJsDatabase, sql: string, params?: BindParams): void {
  db.run(sql, params);
}

/** Fetch the first row matching a query, or undefined. */
export function getRow<T = Record<string, unknown>>(
  db: SqlJsDatabase,
  sql: string,
  params?: BindParams,
): T | undefined {
  const stmt = db.prepare(sql);
  try {
    if (params !== undefined) stmt.bind(params);
    if (stmt.step()) return stmt.getAsObject() as T;
    return undefined;
  } finally {
    stmt.free();
  }
}

/** Fetch all rows matching a query. */
export function getAll<T = Record<string, unknown>>(
  db: SqlJsDatabase,
  sql: string,
  params?: BindParams,
): T[] {
  const stmt = db.prepare(sql);
  const out: T[] = [];
  try {
    if (params !== undefined) stmt.bind(params);
    while (stmt.step()) out.push(stmt.getAsObject() as T);
    return out;
  } finally {
    stmt.free();
  }
}

/**
 * Create a fresh in-memory sql.js database with the Flow relational schema
 * (documents/links/tags/properties/chunks) and foreign keys enabled.
 *
 * The `links.resolved_id → documents.id ON DELETE SET NULL` foreign key is
 * the structural fix for the "stale resolved link after delete/rename" bug:
 * removing a document automatically un-resolves every link that pointed at
 * it, in the same statement, so the next resolveLinks() pass re-resolves it
 * (or correctly reports it broken) instead of silently keeping a reference
 * to a document that no longer exists.
 */
export function createSchema(): SqlJsDatabase {
  // Constructed synchronously; caller must have already awaited loadSqlJs()
  // at least once in this process (GraphDatabase.open() guarantees this).
  const SQL = getLoadedSqlJsOrThrow();
  const db = new SQL.Database();
  db.run("PRAGMA foreign_keys = ON;");
  db.run(`
    CREATE TABLE documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      path TEXT NOT NULL UNIQUE,
      path_lower TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      title_lower TEXT NOT NULL DEFAULT '',
      aliases TEXT NOT NULL DEFAULT '[]',
      stem_lower TEXT NOT NULL,
      basename_lower TEXT NOT NULL,
      hash TEXT NOT NULL DEFAULT '',
      indexed_at INTEGER NOT NULL DEFAULT 0,
      -- 1 once the headings table holds this doc's headings (spec 172);
      -- 0 = unknown (non-Markdown, or an old graph.json without them).
      headings_stored INTEGER NOT NULL DEFAULT 0,
      -- 1 for a graph loaded from a pre-v12 string-only properties map.
      legacy_properties INTEGER NOT NULL DEFAULT 0,
      -- 'unparseable' when the note's YAML frontmatter failed to parse.
      frontmatter_parse TEXT NOT NULL DEFAULT 'ok'
    );
    CREATE INDEX idx_documents_path_lower ON documents(path_lower);
    CREATE INDEX idx_documents_title_lower ON documents(title_lower);
    CREATE INDEX idx_documents_stem_lower ON documents(stem_lower);
    CREATE INDEX idx_documents_basename_lower ON documents(basename_lower);

    CREATE TABLE links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      target_title TEXT NOT NULL,
      raw_target TEXT NOT NULL,
      link_type TEXT NOT NULL,
      fragment TEXT NOT NULL DEFAULT '',
      alias TEXT NOT NULL DEFAULT '',
      embedded INTEGER NOT NULL DEFAULT 0,
      line_number INTEGER NOT NULL,
      context TEXT NOT NULL,
      resolved_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
      -- Frontmatter key that produced the link; '' for body/markdown links.
      property_key TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX idx_links_source ON links(source_id);
    CREATE INDEX idx_links_resolved ON links(resolved_id);
    CREATE INDEX idx_links_target_title_lower ON links(target_title);
    CREATE INDEX idx_links_property_key ON links(property_key, resolved_id);

    CREATE TABLE tags (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      doc_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      tag TEXT NOT NULL,
      tag_lower TEXT NOT NULL,
      source TEXT NOT NULL
    );
    CREATE INDEX idx_tags_doc ON tags(doc_id);
    CREATE INDEX idx_tags_tag_lower ON tags(tag_lower);

    CREATE TABLE properties (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      doc_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      key TEXT NOT NULL,
      -- Legacy string map value (compatibility for MCP/LM readers).
      value TEXT NOT NULL,
      -- Original YAML source text + typed JSON value (schema v12).
      raw TEXT NOT NULL DEFAULT '',
      kind TEXT NOT NULL DEFAULT 'string',
      typed_json TEXT NOT NULL DEFAULT 'null'
    );
    CREATE INDEX idx_properties_doc ON properties(doc_id);

    CREATE TABLE chunks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      doc_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      header_path TEXT NOT NULL,
      content TEXT NOT NULL,
      token_count INTEGER NOT NULL
    );
    CREATE INDEX idx_chunks_doc ON chunks(doc_id);

    CREATE TABLE headings (
      doc_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      level INTEGER NOT NULL,
      text TEXT NOT NULL,
      slug TEXT NOT NULL,
      line INTEGER NOT NULL
    );
    CREATE INDEX idx_headings_doc ON headings(doc_id);

    CREATE TABLE blocks (
      doc_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      block_id TEXT NOT NULL,
      line INTEGER NOT NULL
    );
    CREATE INDEX idx_blocks_doc ON blocks(doc_id);
  `);
  return db;
}

let cachedSql: SqlJsStatic | null = null;

/** Must only be called after loadSqlJs() has resolved at least once. */
export function getLoadedSqlJsOrThrow(): SqlJsStatic {
  if (!cachedSql) {
    throw new Error(
      "[Flow] sql.js not initialized — call `await loadSqlJs()` before creating a schema.",
    );
  }
  return cachedSql;
}

/** Await + cache the module so synchronous callers (reload(), clearAllDocuments()) can use it. */
export async function ensureSqlJsLoaded(): Promise<SqlJsStatic> {
  cachedSql = await loadSqlJs();
  return cachedSql;
}
