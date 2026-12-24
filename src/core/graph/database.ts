/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * Knowledge Graph storage — sql.js (WASM SQLite) in-process engine, JSON persistence.
 *
 * Two layers, deliberately separate:
 *  - LIVE store: an in-memory sql.js database (documents/links/tags/properties/
 *    chunks tables with real foreign keys). This is what every method in this
 *    class reads and writes during a session. The `links.resolved_id` foreign
 *    key (`ON DELETE SET NULL`) is what makes deleting/renaming a document
 *    structurally safe — every link pointing at it is automatically
 *    un-resolved in the same statement, instead of relying on every call site
 *    remembering to clean up stale references by hand.
 *  - DISK format: unchanged. Still two JSON files per workspace, in
 *    getWorkspaceStorageDir() (core/graph/storagePaths.ts):
 *      graph.json  — structure, links, metadata
 *      search.json — full-text bodies for FlexSearch
 *    graph.json/search.json remain the durable, human/AI-readable artifacts,
 *    typed in core/graph/types.ts, read by the MCP server and LM tools (ADR 0003).
 *
 * No native addons: sql.js is WASM (ADR 0003; its ban on native SQLite and
 * JSON format stay in force).
 */

import * as path from "path";
import * as fs from "fs";
import type {
  GraphDocument,
  BacklinkEntry,
  SearchResult,
  Chunk,
} from "./engineTypes";
import {
  claimWorkspaceDir,
  resolveGraphJsonPath,
  resolveSearchJsonPath,
} from "./storagePaths";
import type { GraphSnapshot } from "./types";
import { createIgnoreMatcher } from "../../shared/ignorePatterns";
import {
  readVaultEngineConfig,
  writeVaultEngineLog,
  type VaultEngineConfig,
  type VaultEngineLogLevel,
  type VaultEngineOptions,
} from "./engineOptions";
import type { HeadingInfo, StoredHeading } from "../../shared/headingUtils";
import * as headingStore from "./graphHeadings";
import {
  basenameOf,
  computeGraphSnapshot,
  importGraphSnapshot,
  parseAliasesJson,
  stemOf,
  type DocRow,
  type LinkRow,
} from "./graphJsonCodec";
import { GraphFileWriter } from "./graphFileWriter";
import { GraphSearchIndex } from "./searchIndex";
import { queryUnlinkedReferences } from "./unlinkedReferences";
import {
  queryAllWikilinks,
  queryOutgoingLinks,
  type OutgoingLinkRecord,
} from "./graphLinkQueries";
import { SearchBodyLoader } from "./searchBodyLoader";
import {
  buildNoteIndex,
  resolveNote,
  type NoteIndex,
} from "../../shared/noteResolution";
import { foldTags } from "./tags";
import {
  computeLinkHealth,
  DISK_LINK_HEALTH_IO,
  type LinkHealth,
  type WikilinkRecord,
} from "./linkHealth";
import {
  ensureSqlJsLoaded,
  createSchema,
  run,
  getRow,
  getAll,
  type SqlJsDatabase,
} from "./sqlEngine";

/** graph.json — the persisted format lives in the shared graph core (ADR 0003). */
export type GraphJson = GraphSnapshot;

function normalizeTarget(raw: string): string {
  let value = raw.trim().toLowerCase();
  const aliasIdx = value.indexOf("|");
  if (aliasIdx !== -1) value = value.slice(0, aliasIdx).trim();
  value = value.split("#")[0].trim();
  if (!value) return "";
  const base = path.basename(value);
  return path.basename(base, path.extname(base)).trim().toLowerCase();
}

export class GraphDatabase {
  private db: SqlJsDatabase | null = null;
  private readonly searchIndex = new GraphSearchIndex(); // FTS, outside SQL
  private graphJsonPath = "";
  private searchJsonPath = "";
  private workspacePath_ = "";
  private readonly engineOptions: VaultEngineOptions;
  // One writer for the instance's lifetime: its generation counters must
  // survive close()/open() so an old async flush never publishes over newer data.
  private readonly writer: GraphFileWriter;
  // search.json bodies load after open() resolves (spec 172 A1).
  private readonly bodies: SearchBodyLoader;

  constructor(engineOptions: VaultEngineOptions = {}) {
    this.engineOptions = engineOptions;
    this.writer = new GraphFileWriter(
      () => ({ graph: this.graphJsonPath, search: this.searchJsonPath }),
      () => ({
        graph: JSON.stringify(
          computeGraphSnapshot(
            this.sql(),
            this.workspacePath_,
            this.getLinkHealth(),
            this.getConfig().linkGuardianIgnore,
          ),
          null,
          2,
        ),
        search: this.bodies.serializeForSave(),
      }),
      () => this.db !== null && this.graphJsonPath !== "",
      (message) => this.log("error", message),
    );
    this.bodies = new SearchBodyLoader(
      this.searchIndex,
      () => this.db,
      () => this.searchJsonPath,
      () => this.getConfig().fullTextSearch,
      (message) => this.log("warn", message),
    );
  }

  /** Current injected settings (the adapter may return live values). */
  getConfig(): VaultEngineConfig {
    return readVaultEngineConfig(this.engineOptions);
  }

  private log(level: VaultEngineLogLevel, message: string): void {
    writeVaultEngineLog(this.engineOptions, level, message);
  }

  private sql(): SqlJsDatabase {
    if (!this.db) throw new Error("[Flow] GraphDatabase used before open()");
    return this.db;
  }

  async open(workspacePath: string): Promise<void> {
    this.workspacePath_ = workspacePath;
    const storageRoot = this.engineOptions.storageRoot;
    this.graphJsonPath = resolveGraphJsonPath(workspacePath, storageRoot);
    this.searchJsonPath = resolveSearchJsonPath(workspacePath, storageRoot);
    try {
      claimWorkspaceDir(path.dirname(this.graphJsonPath), workspacePath);
    } catch (err) {
      this.log(
        "error",
        `Failed to create storage directory: ${err instanceof Error ? err.message : err}`,
      );
      throw err;
    }
    await ensureSqlJsLoaded();
    this.db = createSchema();
    this.importGraphJson(await this.readGraphJson());
    this.bodies.loadInBackground();
    // Do NOT flush here — flushing an empty (or just-loaded) DB would overwrite the
    // persisted graph.json from the previous session before any indexing has run.
    // The directory was already created by mkdirSync above. A save will happen after
    // indexing completes via saveNow() / scheduleSave().
  }

  close(): void {
    // Always flush on close to preserve any in-memory writes
    this.writer.saveNow();
    this.bodies.cancel();
    this.db?.close();
    this.db = null;
    this.searchIndex.clear();
  }

  /**
   * Reload from disk without flushing current in-memory state first.
   * Called by the MCP file watcher when an external agent writes a file
   * has written a new graph.json that we should pick up.
   */
  async reload(): Promise<void> {
    const json = await this.readGraphJson();
    this.bodies.cancel();
    this.searchIndex.clear();
    this.db?.close();
    this.db = createSchema();
    this.importGraphJson(json);
    this.bodies.loadInBackground();
  }

  getDbPath(): string {
    return this.graphJsonPath;
  }

  /** graph.json parsed without blocking; null when missing or corrupt. */
  private async readGraphJson(): Promise<GraphJson | null> {
    try {
      const raw = await fs.promises.readFile(this.graphJsonPath, "utf-8");
      return JSON.parse(raw) as GraphJson;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      this.log(
        "warn",
        `graph.json corrupt — starting fresh: ${err instanceof Error ? err.message : err}`,
      );
      return null;
    }
  }

  private importGraphJson(json: GraphJson | null): void {
    if (!json) return;
    try {
      importGraphSnapshot(this.sql(), json);
    } catch (err) {
      this.log(
        "warn",
        `graph.json corrupt — starting fresh: ${err instanceof Error ? err.message : err}`,
      );
      this.db?.close();
      this.db = createSchema();
    }
  }

  /** Full-text search off: drop bodies; the next save deletes search.json. */
  clearFullText(): void {
    this.bodies.clear();
    this.writer.scheduleSave();
  }

  /** Resolves once search bodies are loaded and the index is built. */
  whenSearchReady(): Promise<void> {
    return this.bodies.whenReady();
  }

  /** True while search bodies load or the FlexSearch index builds. */
  isIndexing(): boolean {
    return this.bodies.isIndexing();
  }

  flushAsync(): Promise<void> {
    return this.writer.flushAsync();
  }

  scheduleSave(): void {
    this.writer.scheduleSave();
  }

  saveNow(): void {
    this.writer.saveNow();
  }

  upsertDocument(
    relativePath: string,
    title: string,
    hash: string,
    aliases: string[] = [],
  ): number {
    const existing = getRow<DocRow>(
      this.sql(),
      "SELECT id FROM documents WHERE path = ?",
      [relativePath],
    );
    const aliasesJson = JSON.stringify(aliases);
    if (existing) {
      run(
        this.sql(),
        "UPDATE documents SET title = ?, title_lower = ?, aliases = ?, hash = ?, indexed_at = ? WHERE id = ?",
        [
          title,
          title.toLowerCase(),
          aliasesJson,
          hash,
          Date.now(),
          existing.id,
        ],
      );
      return existing.id;
    }
    run(
      this.sql(),
      `INSERT INTO documents (path, path_lower, title, title_lower, aliases, stem_lower, basename_lower, hash, indexed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        relativePath,
        relativePath.toLowerCase(),
        title,
        title.toLowerCase(),
        aliasesJson,
        stemOf(relativePath),
        basenameOf(relativePath),
        hash,
        Date.now(),
      ],
    );
    return getRow<{ id: number }>(
      this.sql(),
      "SELECT last_insert_rowid() as id",
    )!.id;
  }

  getDocumentByPath(relativePath: string): GraphDocument | null {
    const row = getRow<DocRow>(
      this.sql(),
      "SELECT id, path, title, hash, indexed_at, aliases FROM documents WHERE path = ?",
      [relativePath],
    );
    if (!row) return null;
    return {
      id: row.id,
      path: row.path,
      title: row.title,
      hash: row.hash,
      indexedAt: row.indexed_at,
      aliases: parseAliasesJson(row.aliases),
    };
  }

  /**
   * Delete a document. Thanks to the `links.resolved_id ON DELETE SET NULL`
   * and `tags/properties/chunks.doc_id ON DELETE CASCADE` foreign keys, this
   * single statement also:
   *   - drops every link/tag/property/chunk row owned by this document
   *   - un-resolves every link IN OTHER DOCUMENTS that pointed at this path,
   *     so the next resolveLinks() pass retries them (picking up a renamed-to
   *     file, or correctly reporting a broken link) instead of keeping a
   *     dangling reference forever.
   */
  deleteDocument(relativePath: string): void {
    const row = getRow<{ id: number }>(
      this.sql(),
      "SELECT id FROM documents WHERE path = ?",
      [relativePath],
    );
    if (!row) return;
    run(this.sql(), "DELETE FROM documents WHERE id = ?", [row.id]);
    this.searchIndex.remove(relativePath);
  }

  clearAllDocuments(): void {
    this.bodies.cancel();
    this.db?.close();
    this.db = createSchema();
    this.searchIndex.clear();
    this.searchIndex.rebuild();
  }

  /**
   * Remove every document whose path is not in `onDiskPaths`. Deletion goes
   * through deleteDocument() (per-row) so the FK cascade/set-null behaviour
   * described above applies uniformly — no separate manual "null out stale
   * resolvedPath" step is needed here anymore.
   */
  pruneDeletedDocuments(onDiskPaths: Set<string>): number {
    const rows = getAll<{ path: string }>(
      this.sql(),
      "SELECT path FROM documents",
    );
    let pruned = 0;
    for (const { path: relPath } of rows) {
      if (!onDiskPaths.has(relPath)) {
        this.deleteDocument(relPath);
        pruned++;
      }
    }
    return pruned;
  }

  getDocumentHash(relativePath: string): string | null {
    const row = getRow<{ hash: string }>(
      this.sql(),
      "SELECT hash FROM documents WHERE path = ?",
      [relativePath],
    );
    return row?.hash ?? null;
  }
  getDocumentIndexedAt(relativePath: string): number {
    const row = getRow<{ indexed_at: number }>(
      this.sql(),
      "SELECT indexed_at FROM documents WHERE path = ?",
      [relativePath],
    );
    return row?.indexed_at ?? 0;
  }
  getDocumentCount(): number {
    return getRow<{ c: number }>(
      this.sql(),
      "SELECT COUNT(*) as c FROM documents",
    )!.c;
  }
  getAllDocuments(): Array<{
    id: number;
    path: string;
    title: string;
    aliases?: string[];
  }> {
    return getAll<{
      id: number;
      path: string;
      title: string;
      aliases?: string;
    }>(
      this.sql(),
      "SELECT id, path, title, aliases FROM documents ORDER BY path ASC",
    ).map((d) => ({ ...d, aliases: parseAliasesJson(d.aliases) }));
  }

  clearLinksForDocument(docId: number): void {
    run(this.sql(), "DELETE FROM links WHERE source_id = ?", [docId]);
  }

  insertLink(
    sourceId: number,
    targetTitle: string,
    lineNumber: number,
    context: string,
    rawTarget: string = targetTitle,
    linkType: "wikilink" | "markdown" = "wikilink",
    fragment: string = "",
    alias: string = "",
    embedded: boolean = false,
  ): void {
    run(
      this.sql(),
      `INSERT INTO links (source_id, target_title, raw_target, link_type, fragment, alias, embedded, line_number, context, resolved_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      [
        sourceId,
        targetTitle,
        rawTarget,
        linkType,
        fragment,
        alias,
        embedded ? 1 : 0,
        lineNumber,
        context,
      ],
    );
  }

  /**
   * (Re-)resolve every link with the shared note-resolution rule
   * (src/shared/noteResolution.ts) — the same one the editor and the AI
   * tools use:
   *  - wikilinks (and extension-less markdown hrefs): path/suffix →
   *    filename → title, ties broken by the note nearest the linking file;
   *  - markdown links with an extension: the exact file only — a link to a
   *    file that does not exist is broken, not bound to a same-named note.
   * Every link is recomputed, not just unresolved ones, so a link re-binds
   * when a nearer same-named note appears and un-binds when its target goes.
   * Only rows whose target changed are written.
   */
  resolveLinks(): void {
    const docs = getAll<{
      id: number;
      path: string;
      title: string;
      aliases?: string;
    }>(this.sql(), "SELECT id, path, title, aliases FROM documents").map(
      (d) => ({ ...d, aliases: parseAliasesJson(d.aliases) }),
    );
    const idByPath = new Map(docs.map((d) => [d.path, d.id]));
    const idByLowerPath = new Map(
      docs.map((d) => [d.path.toLowerCase(), d.id]),
    );
    const index = buildNoteIndex(docs);

    const links = getAll<{
      id: number;
      target_title: string;
      link_type: "wikilink" | "markdown";
      resolved_id: number | null;
      source_path: string;
    }>(
      this.sql(),
      `SELECT links.id, links.target_title, links.link_type, links.resolved_id,
              src.path AS source_path
       FROM links JOIN documents src ON links.source_id = src.id`,
    );
    for (const link of links) {
      const targetId = this.resolveLinkTarget(
        link,
        index,
        idByPath,
        idByLowerPath,
      );
      if (targetId !== link.resolved_id) {
        run(this.sql(), "UPDATE links SET resolved_id = ? WHERE id = ?", [
          targetId,
          link.id,
        ]);
      }
    }
  }

  private resolveLinkTarget(
    link: { target_title: string; link_type: string; source_path: string },
    index: NoteIndex,
    idByPath: Map<string, number>,
    idByLowerPath: Map<string, number>,
  ): number | null {
    const target = link.target_title.trim();
    if (!target) return null;
    if (link.link_type === "markdown" && path.extname(target)) {
      return idByLowerPath.get(target.toLowerCase()) ?? null;
    }
    const resolved = resolveNote(index, target, link.source_path).path;
    return resolved ? (idByPath.get(resolved) ?? null) : null;
  }

  getBacklinks(docPath: string): BacklinkEntry[] {
    const doc = getRow<DocRow>(
      this.sql(),
      "SELECT id, title FROM documents WHERE path = ?",
      [docPath],
    );
    if (!doc) return [];
    const titleLower = (doc.title ?? "").toLowerCase();
    const baseId = path.basename(docPath, path.extname(docPath)).toLowerCase();

    const results: BacklinkEntry[] = [];

    // Resolved links pointing directly at this document.
    const resolvedRows = getAll<
      LinkRow & { source_path: string; source_title: string }
    >(
      this.sql(),
      `SELECT links.*, src.path as source_path, src.title as source_title
       FROM links JOIN documents src ON links.source_id = src.id
       WHERE links.resolved_id = ?`,
      [doc.id],
    );
    for (const l of resolvedRows) {
      results.push({
        sourcePath: l.source_path,
        sourceTitle: l.source_title,
        context: l.context,
        lineNumber: l.line_number,
        rawTarget: l.raw_target,
        linkType: l.link_type,
      });
    }

    // Fallback: unresolved links whose raw target text matches this
    // document's title/stem by normalized text comparison (mirrors the
    // pre-sql.js heuristic — kept in JS since normalizeTarget() is not a
    // trivial SQL expression).
    const unresolvedRows = getAll<
      LinkRow & { source_path: string; source_title: string }
    >(
      this.sql(),
      `SELECT links.*, src.path as source_path, src.title as source_title
       FROM links JOIN documents src ON links.source_id = src.id
       WHERE links.resolved_id IS NULL AND src.path != ?`,
      [docPath],
    );
    for (const l of unresolvedRows) {
      const tL = l.target_title.toLowerCase();
      const norm = normalizeTarget(tL);
      if (tL === titleLower || norm === titleLower || norm === baseId) {
        results.push({
          sourcePath: l.source_path,
          sourceTitle: l.source_title,
          context: l.context,
          lineNumber: l.line_number,
          rawTarget: l.raw_target,
          linkType: l.link_type,
        });
      }
    }

    return results.sort((a, b) => a.sourcePath.localeCompare(b.sourcePath));
  }

  getBrokenLinks(): Array<{
    from: string;
    target: string;
    line: number;
    text: string;
  }> {
    const rows = getAll<LinkRow & { source_path: string }>(
      this.sql(),
      `SELECT links.*, src.path as source_path
       FROM links JOIN documents src ON links.source_id = src.id
       WHERE links.resolved_id IS NULL`,
    );
    return rows
      .map((l) => ({
        from: l.source_path,
        target: l.target_title,
        line: l.line_number,
        text: l.context,
      }))
      .sort((a, b) => a.from.localeCompare(b.from) || a.line - b.line);
  }

  getDocsForTag(tag: string): Array<{ path: string; title: string }> {
    const tagLower = tag.toLowerCase();
    return getAll<{ path: string; title: string }>(
      this.sql(),
      `SELECT DISTINCT documents.path as path, documents.title as title
       FROM tags JOIN documents ON tags.doc_id = documents.id
       WHERE tags.tag_lower = ?
       ORDER BY documents.title ASC`,
      [tagLower],
    ).map((r) => ({ path: r.path, title: r.title || r.path }));
  }

  // Headings stored in the graph (spec 172), else parsed from the FTS body.
  getDocumentHeadings(relPath: string): headingStore.SectionHeading[] {
    const body = this.searchIndex.get(relPath)?.body;
    return headingStore.sectionHeadings(this.getStoredHeadings(relPath), body);
  }
  getStoredHeadings(relPath: string): HeadingInfo[] | undefined {
    return headingStore.readStoredHeadings(this.sql(), relPath);
  }

  replaceHeadings(docId: number, headings?: readonly StoredHeading[]): void {
    headingStore.replaceStoredHeadings(this.sql(), docId, headings);
  }

  replaceBlocks(docId: number, blocks?: readonly string[]): void {
    run(this.sql(), "DELETE FROM blocks WHERE doc_id = ?", [docId]);
    for (const blockId of blocks ?? []) {
      run(
        this.sql(),
        "INSERT INTO blocks (doc_id, block_id, line) VALUES (?, ?, 0)",
        [docId, blockId],
      );
    }
  }

  getDocumentBlocks(relPath: string): string[] {
    return getAll<{ block_id: string }>(
      this.sql(),
      `SELECT blocks.block_id AS block_id
       FROM blocks JOIN documents ON blocks.doc_id = documents.id
       WHERE documents.path = ? ORDER BY blocks.rowid ASC`,
      [relPath],
    ).map((r) => r.block_id);
  }

  getUnlinkedReferences(docPath: string): BacklinkEntry[] {
    return queryUnlinkedReferences(
      this.sql(),
      () => this.searchIndex.entries(),
      docPath,
    );
  }

  clearTagsForDocument(docId: number): void {
    run(this.sql(), "DELETE FROM tags WHERE doc_id = ?", [docId]);
  }
  insertTag(
    docId: number,
    tag: string,
    source: "inline" | "frontmatter",
  ): void {
    run(
      this.sql(),
      "INSERT INTO tags (doc_id, tag, tag_lower, source) VALUES (?, ?, ?, ?)",
      [docId, tag, tag.toLowerCase(), source],
    );
  }
  /**
   * Every tag, case-insensitively, with the number of documents carrying it
   * (core/graph/tags.ts). Counting rows double-counted a tag a document both
   * declares in frontmatter and uses inline, and split `#API`/`#api`.
   */
  getAllTags(): Array<{ tag: string; count: number }> {
    const bySpelling: Record<string, string[]> = {};
    for (const r of getAll<{ tag: string; doc_id: number }>(
      this.sql(),
      "SELECT DISTINCT tag, doc_id FROM tags",
    )) {
      (bySpelling[r.tag] ??= []).push(String(r.doc_id));
    }
    return [...foldTags(bySpelling).values()]
      .map(({ tag, paths }) => ({ tag, count: paths.length }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  }
  getTagsForDocument(docPath: string): string[] {
    return getAll<{ tag: string }>(
      this.sql(),
      `SELECT DISTINCT tags.tag as tag
       FROM tags JOIN documents ON tags.doc_id = documents.id
       WHERE documents.path = ?
       ORDER BY tags.tag ASC`,
      [docPath],
    ).map((r) => r.tag);
  }

  clearPropertiesForDocument(docId: number): void {
    run(this.sql(), "DELETE FROM properties WHERE doc_id = ?", [docId]);
  }
  insertProperty(docId: number, key: string, value: string): void {
    run(
      this.sql(),
      "INSERT INTO properties (doc_id, key, value) VALUES (?, ?, ?)",
      [docId, key, value],
    );
  }

  getPropertiesForDocument(
    relativePath: string,
  ): Array<{ key: string; value: string }> {
    return getAll<{ key: string; value: string }>(
      this.sql(),
      `SELECT properties.key as key, properties.value as value
       FROM properties JOIN documents ON properties.doc_id = documents.id
       WHERE documents.path = ?`,
      [relativePath],
    );
  }

  clearFtsForDocument(docId: number): void {
    const row = getRow<{ path: string }>(
      this.sql(),
      "SELECT path FROM documents WHERE id = ?",
      [docId],
    );
    if (!row) return;
    this.searchIndex.remove(row.path);
  }

  clearDocumentData(docId: number, includeProperties = false): void {
    this.clearLinksForDocument(docId);
    this.clearTagsForDocument(docId);
    this.clearFtsForDocument(docId);
    if (includeProperties) this.clearPropertiesForDocument(docId);
  }

  upsertFts(docId: number, title: string, body: string): void {
    const row = getRow<{ path: string }>(
      this.sql(),
      "SELECT path FROM documents WHERE id = ?",
      [docId],
    );
    if (!row) return;
    this.searchIndex.set(row.path, title, body);
  }

  /**
   * Workspace search — the shared ranked search with a substring fallback
   * (core/graph/searchIndex.ts), the same one the MCP / LM tools answer
   * with. Hits whose document is no longer indexed are skipped.
   */
  search(query: string, limit = 50): SearchResult[] {
    if (this.isIndexing()) return [];
    try {
      const output: SearchResult[] = [];
      for (const hit of this.searchIndex.search(query, limit)) {
        const doc = getRow<{ title: string }>(
          this.sql(),
          "SELECT title FROM documents WHERE path = ?",
          [hit.path],
        );
        if (doc)
          output.push({
            path: hit.path,
            title: doc.title,
            snippet: hit.snippet,
          });
      }
      return output;
    } catch {
      return [];
    }
  }

  begin(): void {
    /* no-op: sql.js runs each statement immediately; graph.json flush on commit() */
  }
  commit(): void {
    this.writer.flushSync();
  }

  clearChunksForDocument(docId: number): void {
    run(this.sql(), "DELETE FROM chunks WHERE doc_id = ?", [docId]);
  }

  insertChunk(
    docId: number,
    headerPath: string,
    content: string,
    tokenCount: number,
  ): number {
    const doc = getRow<{ id: number }>(
      this.sql(),
      "SELECT id FROM documents WHERE id = ?",
      [docId],
    );
    if (!doc) return -1;
    run(
      this.sql(),
      "INSERT INTO chunks (doc_id, header_path, content, token_count) VALUES (?, ?, ?, ?)",
      [docId, headerPath, content, tokenCount],
    );
    return getRow<{ id: number }>(
      this.sql(),
      "SELECT last_insert_rowid() as id",
    )!.id;
  }

  getChunksForDocument(docId: number): Chunk[] {
    return getAll<{
      id: number;
      header_path: string;
      content: string;
      token_count: number;
    }>(
      this.sql(),
      "SELECT id, header_path, content, token_count FROM chunks WHERE doc_id = ? ORDER BY id ASC",
      [docId],
    ).map((c) => ({
      id: c.id,
      docId,
      headerPath: c.header_path,
      content: c.content,
      tokenCount: c.token_count,
    }));
  }

  getChunkById(chunkId: number): Chunk | null {
    const c = getRow<{
      id: number;
      doc_id: number;
      header_path: string;
      content: string;
      token_count: number;
    }>(
      this.sql(),
      "SELECT id, doc_id, header_path, content, token_count FROM chunks WHERE id = ?",
      [chunkId],
    );
    if (!c) return null;
    return {
      id: c.id,
      docId: c.doc_id,
      headerPath: c.header_path,
      content: c.content,
      tokenCount: c.token_count,
    };
  }

  getAllChunkIds(): number[] {
    return getAll<{ id: number }>(
      this.sql(),
      "SELECT id FROM chunks ORDER BY id ASC",
    ).map((r) => r.id);
  }
  getChunkCount(): number {
    return getRow<{ c: number }>(
      this.sql(),
      "SELECT COUNT(*) as c FROM chunks",
    )!.c;
  }
  getLinkCount(): number {
    return getRow<{ c: number }>(this.sql(), "SELECT COUNT(*) as c FROM links")!
      .c;
  }
  getPropertyCount(): number {
    return getRow<{ c: number }>(
      this.sql(),
      "SELECT COUNT(*) as c FROM properties",
    )!.c;
  }

  getDocumentById(docId: number): GraphDocument | null {
    const row = getRow<DocRow>(
      this.sql(),
      "SELECT id, path, title, hash, indexed_at FROM documents WHERE id = ?",
      [docId],
    );
    if (!row) return null;
    return {
      id: row.id,
      path: row.path,
      title: row.title,
      hash: row.hash,
      indexedAt: row.indexed_at,
    };
  }

  getOutgoingLinks(docPath: string): OutgoingLinkRecord[] {
    return queryOutgoingLinks(this.sql(), docPath);
  }

  getAllMarkdownLinks(): Array<{
    sourcePath: string;
    rawTarget: string;
    lineNumber: number;
    context: string;
  }> {
    return getAll<LinkRow & { source_path: string }>(
      this.sql(),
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
  getAllWikilinks(): WikilinkRecord[] {
    return queryAllWikilinks(this.sql());
  }

  /** The indexed body of a document, if it has one. */
  getDocumentBody(relPath: string): string | undefined {
    return this.searchIndex.get(relPath)?.body;
  }

  /**
   * Broken and ambiguous links for the whole workspace — the one definition
   * (linkGuardian/linkHealth.ts) shared by graph.json, the status bar and
   * Link Guardian. Checks the real filesystem, so links to images and other
   * files that exist are never reported.
   */
  getLinkHealth(): LinkHealth {
    if (!this.workspacePath_ || !this.db) return { broken: [], ambiguous: [] };
    const matcher = createIgnoreMatcher(this.getConfig().linkGuardianIgnore, {
      caseInsensitive: process.platform !== "linux",
    });
    return computeLinkHealth(this, this.workspacePath_, DISK_LINK_HEALTH_IO, {
      isIgnored: (relPath) => matcher.match(relPath).ignored,
    });
  }

  getLinkedDocIds(docId: number): number[] {
    return getAll<{ resolved_id: number }>(
      this.sql(),
      "SELECT resolved_id FROM links WHERE source_id = ? AND resolved_id IS NOT NULL",
      [docId],
    ).map((r) => r.resolved_id);
  }
}
