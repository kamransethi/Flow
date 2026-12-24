/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * FlowIndexService — single coordinated owner of file-system watching and
 * change dispatch for the Flow knowledge graph, per workspace folder.
 *
 * Root cause it fixes (code review, "stale file names after rename/move"):
 * previously TWO independent mechanisms watched the same .md files —
 * initializeForWikilinks()'s raw FileSystemWatcher, and initialize()'s own
 * FlowWatcher instance for the Knowledge Graph feature — both firing on
 * every change/create/delete and racing each other against the same shared
 * GraphDatabase (they share one instance via wikilinkDatabases reuse). This
 * service is the only thing that opens a FileSystemWatcher for graph file
 * types; both the always-on wikilink indexer and the optional Knowledge
 * Graph feature call ensureWatching() for the same workspace folder and
 * share the result instead of each running their own watcher.
 *
 * It also owns rename coordination. vscode.workspace.onDidRenameFiles fires
 * *in addition to*, not instead of, the raw watcher's delete+create pair for
 * the same physical rename (the OS-level operation really is a delete+create,
 * and FileSystemWatcher observes it independently of the higher-level rename
 * event). Without coordination a rename is processed three times: once by
 * the rich handler that rewrites wikilinks workspace-wide, and twice more by
 * the raw watcher treating it as an unrelated delete + create. handleRename()
 * marks both the old and new relative paths in a short-lived guard so the
 * watcher's shadow events for those exact paths are swallowed instead of
 * redoing (already-idempotent, but wasted and racy) work.
 */

import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";
import { isPathGitIgnored, prefetchGitIgnored } from "./gitIgnore";
import { isGraphPathExcluded } from "./config";
import { WIKILINK_GRAPH_RESOURCE_EXTENSIONS } from "../../core/graph/graphFileTypes";
import { FlowWatcher, LinkedFileWatcher } from "./watcher";
import { linkedLocalPaths } from "../../core/graph/linkHealth";
import {
  indexMarkdownFileForWikilinks,
  indexGraphResourceFileForWikilinks,
  handleDocumentRename,
} from "./flowIndexer";
import { eventBus } from "../../core/eventBus";
import { logError } from "../../core/logger";
import { toErrorMessage } from "../../shared/errorUtils";
import { _state, wikilinkDatabases, notifyWikilinkChange } from "./flowState";
import type { GraphDatabase } from "../../core/graph/database";
import {
  MoveCorrelationHost,
  pruneDeletedDocument,
  DEFAULT_CORRELATION_WINDOW_MS,
} from "./linkGuardian/moveCorrelationHost";
import {
  LinkIntegrityPipeline,
  type PipelineMoveInput,
} from "./linkGuardian/linkIntegrityPipeline";
import { reportDeleteImpacts } from "./linkGuardian/deleteGuard";
import { noteHeadingWatcherIndexed } from "./linkGuardian/headingRenameGuardListener";
import type { HeadingSaveAction } from "./linkGuardian/headingRenameGuard";

/** How long a rename's old/new paths stay guarded against the watcher's shadow events. */
const RENAME_GUARD_MS = 5000;

/** Quiet period that coalesces a burst of file-change events into one flush. */
export const CHANGE_FLUSH_DEBOUNCE_MS = 200;

export interface FlowIndexServiceOptions {
  correlationWindowMs?: number;
  burstCap?: number;
  /** Override for tests; defaults to CHANGE_FLUSH_DEBOUNCE_MS. */
  changeDebounceMs?: number;
  now?: () => number;
}

interface PendingChange {
  workspacePath: string;
  uri: vscode.Uri;
}

interface PendingChanges {
  entries: PendingChange[];
  waiters: Array<() => void>;
  timer: ReturnType<typeof setTimeout>;
}

function toRelPath(workspacePath: string, fsPath: string): string {
  return path.relative(workspacePath, fsPath).split(path.sep).join("/");
}

function toAbsPath(workspacePath: string, relPath: string): string {
  return path.resolve(workspacePath, ...relPath.split("/"));
}

function isSameOrUnderRel(relPath: string, prefix: string): boolean {
  const r = relPath.toLowerCase();
  const p = prefix.toLowerCase();
  return r === p || r.startsWith(`${p}/`);
}

function isMarkdownRelPath(relPath: string): boolean {
  const ext = path.extname(relPath).toLowerCase();
  return ext === ".md" || ext === ".markdown";
}

interface WatchEntry {
  covered: Set<string>;
  instances: Array<FlowWatcher | LinkedFileWatcher>;
}

export class FlowIndexService implements vscode.Disposable {
  private watchers = new Map<string, WatchEntry>();
  private renameGuard = new Set<string>();
  private renameGuardPrefixes = new Set<string>();
  private readonly correlationWindowMs: number;
  private readonly changeDebounceMs: number;
  private readonly correlations: MoveCorrelationHost;
  private readonly pipeline: LinkIntegrityPipeline;

  constructor(options: FlowIndexServiceOptions = {}) {
    this.correlationWindowMs =
      options.correlationWindowMs ?? DEFAULT_CORRELATION_WINDOW_MS;
    this.changeDebounceMs =
      options.changeDebounceMs ?? CHANGE_FLUSH_DEBOUNCE_MS;
    this.pipeline = new LinkIntegrityPipeline({
      getDb: (ws) => wikilinkDatabases.get(ws),
      migrateMove: (ws, oldFsPath, newFsPath) =>
        this.migrateMove(ws, oldFsPath, newFsPath),
      guardMove: (ws, oldFsPath, newFsPath) =>
        this.guardMovedPaths(ws, oldFsPath, newFsPath),
      reindexFile: (ws, uri) => this.handleFileChanged(ws, uri),
    });
    this.correlations = new MoveCorrelationHost(
      {
        getDb: (ws) => wikilinkDatabases.get(ws),
        isKgActive: (ws, db) => this.isKgActive(ws, db),
        indexMarkdown: (ws, db, fsPath) =>
          this.indexMarkdownForWatch(ws, db, fsPath),
        submitMoves: (moves) => this.pipeline.submitMoves(moves),
        reportDeletes: (ws, db, relPaths) =>
          reportDeleteImpacts(ws, db, relPaths),
      },
      {
        correlationWindowMs: this.correlationWindowMs,
        burstCap: options.burstCap,
        now: options.now,
      },
    );
  }

  /**
   * Ensure a workspace folder is being watched for `.md` files, the fixed
   * set of wikilink-linkable resource extensions, and any additional
   * extensions the caller needs (e.g. the Knowledge Graph feature's
   * user-configured `indexerIndexedFileTypes`).
   *
   * Idempotent and additive: calling this twice for the same folder — once
   * from the always-on wikilink indexer, once from the optional Knowledge
   * Graph feature, in either order — never creates two watchers for the
   * same extension. If the second call asks for extensions the first call
   * didn't cover, only those new extensions get an additional watcher.
   */
  ensureWatching(workspacePath: string, extraFileTypes: string[] = []): void {
    const wanted = new Set<string>([
      ".md",
      ...WIKILINK_GRAPH_RESOURCE_EXTENSIONS,
      ...extraFileTypes,
    ]);
    let entry = this.watchers.get(workspacePath);
    if (!entry) {
      entry = { covered: new Set(), instances: [] };
      this.watchers.set(workspacePath, entry);
      // Images, PDFs and other linked files: create/delete changes whether a
      // link is broken (linkGuardian/linkHealth.ts).
      const linked = new LinkedFileWatcher(
        workspacePath,
        (relPaths) =>
          void this.handleLinkedFilesChanged(workspacePath, relPaths),
      );
      linked.start();
      entry.instances.push(linked);
    }
    const newExts = [...wanted].filter((ext) => !entry!.covered.has(ext));
    if (newExts.length === 0) return;
    for (const ext of newExts) entry.covered.add(ext);

    const patterns = newExts.map(
      (ext) => new vscode.RelativePattern(workspacePath, `**/*${ext}`),
    );
    const watcher = new FlowWatcher(
      patterns,
      (uri) => void this.handleFileChanged(workspacePath, uri),
      (uri) => void this.handleFileDeleted(workspacePath, uri),
    );
    watcher.start();
    entry.instances.push(watcher);
  }

  /** Stop and forget the watcher(s) for a workspace folder (e.g. folder removed). */
  stopWatching(workspacePath: string): void {
    const entry = this.watchers.get(workspacePath);
    if (entry) {
      for (const watcher of entry.instances) watcher.dispose();
      this.watchers.delete(workspacePath);
    }
    this.correlations.clear(workspacePath);
  }

  private readonly pendingChanges = new Map<string, PendingChanges>();

  dispose(): void {
    for (const workspacePath of [...this.watchers.keys()]) {
      this.stopWatching(workspacePath);
    }
    this.correlations.dispose();
    for (const pending of this.pendingChanges.values()) {
      clearTimeout(pending.timer);
      for (const resolve of pending.waiters) resolve();
    }
    this.pendingChanges.clear();
    this.renameGuard.clear();
    this.renameGuardPrefixes.clear();
  }

  /** Queue moves from any source into the shared Link Integrity Pipeline. */
  submitMoves(moves: PipelineMoveInput[]): Promise<void> {
    return this.pipeline.submitMoves(moves);
  }

  /**
   * Save-path heading repair or removal report routed through the shared
   * pipeline apply matrix.
   */
  applyHeadingAction(
    workspacePath: string,
    relPath: string,
    action: HeadingSaveAction,
  ): Promise<void> {
    return this.pipeline.applyHeadingAction(workspacePath, relPath, action);
  }

  /**
   * Watcher-driven markdown indexing (create, move-in or external change):
   * diff the changed file's stored headings before the index overwrites
   * them, so external heading edits repair anchors like editor saves do.
   */
  private async indexMarkdownForWatch(
    workspacePath: string,
    db: GraphDatabase,
    fsPath: string,
  ): Promise<void> {
    try {
      await this.pipeline.checkHeadingChange(workspacePath, db, fsPath);
    } catch (err) {
      logError(
        "[LinkIntegrity]",
        `Heading change check failed: ${toErrorMessage(err)}`,
        { toast: false },
      );
    }
    await indexMarkdownFileForWikilinks(
      db,
      workspacePath,
      fsPath,
      this.isKgActive(workspacePath, db),
    );
    noteHeadingWatcherIndexed(fsPath);
  }

  /**
   * Handle a file rename: delegates to the existing wikilink-rewrite +
   * database update logic in flowIndexer.ts, then guards both the old and
   * new relative paths so the raw watcher's shadow delete/create events for
   * this exact rename are ignored instead of redoing the work.
   */
  async handleRename(
    workspacePath: string,
    oldFsPath: string,
    newFsPath: string,
    oldIdentifier: string,
    newIdentifier: string,
  ): Promise<void> {
    if (!wikilinkDatabases.has(workspacePath)) return;
    const oldRelPath = toRelPath(workspacePath, oldFsPath);
    const newRelPath = toRelPath(workspacePath, newFsPath);
    this.guard(workspacePath, oldRelPath);
    this.guard(workspacePath, newRelPath);
    try {
      await handleDocumentRename(
        workspacePath,
        oldFsPath,
        newFsPath,
        oldIdentifier,
        newIdentifier,
      );
    } finally {
      setTimeout(() => {
        this.unguard(workspacePath, oldRelPath);
        this.unguard(workspacePath, newRelPath);
      }, RENAME_GUARD_MS);
    }
  }

  private guardKey(workspacePath: string, relPath: string): string {
    return `${workspacePath}\u0000${relPath}`;
  }
  private guard(workspacePath: string, relPath: string): void {
    this.renameGuard.add(this.guardKey(workspacePath, relPath));
  }
  private unguard(workspacePath: string, relPath: string): void {
    this.renameGuard.delete(this.guardKey(workspacePath, relPath));
  }
  private guardPrefix(workspacePath: string, relPath: string): void {
    this.renameGuardPrefixes.add(
      `${workspacePath}\u0000${relPath.toLowerCase()}`,
    );
  }
  private unguardPrefix(workspacePath: string, relPath: string): void {
    this.renameGuardPrefixes.delete(
      `${workspacePath}\u0000${relPath.toLowerCase()}`,
    );
  }
  private isGuardedByPrefix(workspacePath: string, relPath: string): boolean {
    const rel = relPath.toLowerCase();
    for (const entry of this.renameGuardPrefixes) {
      const prefix = `${workspacePath}\u0000`;
      if (!entry.startsWith(prefix)) continue;
      const guarded = entry.slice(prefix.length);
      if (rel === guarded || rel.startsWith(`${guarded}/`)) return true;
    }
    return false;
  }
  /** Exposed for tests; not part of the public contract. */
  isGuarded(workspacePath: string, relPath: string): boolean {
    return (
      this.renameGuard.has(this.guardKey(workspacePath, relPath)) ||
      this.isGuardedByPrefix(workspacePath, relPath)
    );
  }

  /**
   * Guard both paths of a move against the raw watcher's shadow delete/create
   * events, releasing after RENAME_GUARD_MS.
   */
  private guardMovedPaths(
    workspacePath: string,
    oldFsPath: string,
    newFsPath: string,
  ): void {
    const paths = [
      toRelPath(workspacePath, oldFsPath),
      toRelPath(workspacePath, newFsPath),
    ];
    const isDirectory = fs.existsSync(newFsPath)
      ? fs.statSync(newFsPath).isDirectory()
      : fs.existsSync(oldFsPath) && fs.statSync(oldFsPath).isDirectory();
    for (const relPath of paths) {
      this.guard(workspacePath, relPath);
      if (isDirectory) this.guardPrefix(workspacePath, relPath);
    }
    setTimeout(() => {
      for (const relPath of paths) {
        this.unguard(workspacePath, relPath);
        if (isDirectory) this.unguardPrefix(workspacePath, relPath);
      }
    }, RENAME_GUARD_MS);
  }

  /**
   * Migrate the graph row(s) for a move using the existing rename path. A
   * folder move migrates every indexed markdown document under its old prefix.
   */
  private async migrateMove(
    workspacePath: string,
    oldFsPath: string,
    newFsPath: string,
  ): Promise<void> {
    const db = wikilinkDatabases.get(workspacePath);
    if (!db) return;
    let isDirectory: boolean;
    try {
      isDirectory = fs.statSync(newFsPath).isDirectory();
    } catch {
      isDirectory = false;
    }
    if (!isDirectory) {
      const kgActive = this.isKgActive(workspacePath, db);
      await indexMarkdownFileForWikilinks(
        db,
        workspacePath,
        newFsPath,
        kgActive,
      );
      db.deleteDocument(toRelPath(workspacePath, oldFsPath));
      db.resolveLinks();
      db.scheduleSave();
      notifyWikilinkChange();
      eventBus.emit({
        type: "graph:reindexed",
        workspacePath,
        documentCount: 0,
        source: kgActive ? "kg-incremental" : "wikilink",
      });
      return;
    }

    const oldPrefix = toRelPath(workspacePath, oldFsPath).replace(/\/+$/, "");
    const newPrefix = toRelPath(workspacePath, newFsPath).replace(/\/+$/, "");
    const kgActive = this.isKgActive(workspacePath, db);
    const docs = db
      .getAllDocuments()
      .filter(
        (doc) =>
          isMarkdownRelPath(doc.path) && isSameOrUnderRel(doc.path, oldPrefix),
      );
    for (const doc of docs) {
      const suffix = doc.path.slice(oldPrefix.length).replace(/^\/+/, "");
      const newRel = suffix ? `${newPrefix}/${suffix}` : newPrefix;
      const newAbs = toAbsPath(workspacePath, newRel);
      if (fs.existsSync(newAbs)) {
        await indexMarkdownFileForWikilinks(
          db,
          workspacePath,
          newAbs,
          kgActive,
        );
      }
      db.deleteDocument(doc.path);
    }
    db.resolveLinks();
    db.scheduleSave();
    notifyWikilinkChange();
    eventBus.emit({
      type: "graph:reindexed",
      workspacePath,
      documentCount: 0,
      source: kgActive ? "kg-incremental" : "wikilink",
    });
  }

  /**
   * True when the Knowledge Graph feature owns this workspace's database
   * (i.e. wikilinks and the KG feature share one GraphDatabase instance).
   * Determines whether frontmatter properties get indexed and which
   * "graph:reindexed" source label listeners receive — matching the exact
   * behavior the two formerly-separate watchers each had on their own.
   */
  private isKgActive(workspacePath: string, db: GraphDatabase): boolean {
    return (
      _state.currentWorkspacePath === workspacePath && _state.database === db
    );
  }

  /**
   * Queue a changed file. Bursts (git pull, branch switch) are coalesced:
   * after a short quiet period every queued file is indexed, then links are
   * resolved, saved and listeners notified once. The returned promise
   * resolves after the flush that contains this file.
   */
  handleFileChanged(workspacePath: string, uri: vscode.Uri): Promise<void> {
    if (!wikilinkDatabases.get(workspacePath)) return Promise.resolve();
    return new Promise<void>((resolve) => {
      let pending = this.pendingChanges.get(workspacePath);
      if (pending) clearTimeout(pending.timer);
      else pending = { entries: [], waiters: [], timer: undefined! };
      const existing = pending.entries.find(
        (entry) => entry.uri.fsPath === uri.fsPath,
      );
      if (!existing) {
        pending.entries.push({ workspacePath, uri });
      }
      pending.waiters.push(resolve);
      pending.timer = setTimeout(() => {
        this.pendingChanges.delete(workspacePath);
        void this.flushChanges(workspacePath, pending!);
      }, this.changeDebounceMs);
      this.pendingChanges.set(workspacePath, pending);
    });
  }

  private async flushChanges(
    workspacePath: string,
    pending: PendingChanges,
  ): Promise<void> {
    try {
      const db = wikilinkDatabases.get(workspacePath);
      if (!db) return;
      const candidates = pending.entries.filter(({ uri }) => {
        const relPath = toRelPath(workspacePath, uri.fsPath);
        return (
          !isGraphPathExcluded(relPath) &&
          !this.isGuarded(workspacePath, relPath)
        );
      });
      await prefetchGitIgnored(candidates.map((c) => c.uri.fsPath));
      const kgActive = this.isKgActive(workspacePath, db);
      let indexed = 0;
      const deferrals: Promise<void>[] = [];
      for (const { uri } of candidates) {
        if (await isPathGitIgnored(workspacePath, uri.fsPath)) continue;
        const ext = path.extname(uri.fsPath).toLowerCase();
        if (ext === ".md" || ext === ".markdown") {
          const relPath = toRelPath(workspacePath, uri.fsPath);
          const { deferred } = await this.correlations.handleMarkdownCandidate(
            workspacePath,
            db,
            uri,
            relPath,
          );
          if (deferred) deferrals.push(deferred);
          else indexed++;
        } else {
          await indexGraphResourceFileForWikilinks(
            db,
            workspacePath,
            uri.fsPath,
          );
          indexed++;
        }
      }
      if (indexed > 0) {
        db.resolveLinks();
        db.scheduleSave();
        notifyWikilinkChange();
        eventBus.emit({
          type: "graph:reindexed",
          workspacePath,
          documentCount: 0,
          source: kgActive ? "kg-incremental" : "wikilink",
        });
      }
      if (deferrals.length > 0) await Promise.all(deferrals);
    } finally {
      for (const resolve of pending.waiters) resolve();
    }
  }

  /**
   * A batch of non-markdown files was created or deleted. When any of them
   * is a link target, rewrite graph.json (link health is recomputed when it
   * is written) and refresh the broken-links status bar.
   */
  async handleLinkedFilesChanged(
    workspacePath: string,
    relPaths: string[],
  ): Promise<void> {
    const db = wikilinkDatabases.get(workspacePath);
    if (!db) return;
    const linked = linkedLocalPaths(db, workspacePath);
    if (!relPaths.some((p) => linked.has(p))) return;
    db.scheduleSave();
    notifyWikilinkChange();
  }

  async handleFileDeleted(
    workspacePath: string,
    uri: vscode.Uri,
  ): Promise<void> {
    const db = wikilinkDatabases.get(workspacePath);
    if (!db) return;
    const relPath = toRelPath(workspacePath, uri.fsPath);
    if (isGraphPathExcluded(relPath)) return;
    if (this.isGuarded(workspacePath, relPath)) return;

    if (isMarkdownRelPath(relPath)) {
      const hash = db.getDocumentHash(relPath);
      if (hash) {
        await this.correlations.handleDeleted(
          workspacePath,
          relPath,
          hash,
          db.getStoredHeadings(relPath),
        );
        return;
      }
    }
    try {
      reportDeleteImpacts(workspacePath, db, [relPath]);
    } catch (err) {
      logError(
        "[LinkIntegrity]",
        `Delete impact report failed: ${toErrorMessage(err)}`,
        { toast: false },
      );
    }
    pruneDeletedDocument(
      workspacePath,
      db,
      relPath,
      this.isKgActive(workspacePath, db),
    );
  }
}

/** Single shared instance — one FlowIndexService per extension host process. */
export const flowIndexService = new FlowIndexService();
