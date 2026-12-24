/**
 * The semantic index host service (spec 165 part B): keeps a vector index of
 * every open folder's Markdown in `<workspace storage>/semantic/`, fresh
 * against the knowledge graph (`graph:reindexed`), and answers semantic
 * queries for the LM tool. Embedding runs in a worker thread
 * (dist/semantic-worker.js). Every dependency is injectable for tests.
 */

import * as crypto from "crypto";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { Worker } from "worker_threads";
import {
  SEMANTIC_MODEL,
  type SemanticIndexStatus,
} from "../shared/semanticModel";
import { chunkMarkdown, CHUNKER_VERSION } from "../core/graph/semanticChunker";
import {
  deleteSemanticIndex,
  readSemanticIndex,
  semanticDir,
  semanticIndexSizeBytes,
  writeSemanticIndex,
  type SemanticChunkRow,
  type SemanticIndex,
} from "../core/graph/semanticStore";
import {
  semanticSearch,
  type SemanticSearchResult,
} from "../core/graph/queries/semantic";
import {
  diskBodyReader,
  readGraphSnapshot,
  readSearchBodies,
} from "../core/graph/load";
import {
  resolveGraphJsonPath,
  resolveSearchJsonPath,
} from "../core/graph/storagePaths";
import type { GraphSnapshot } from "../core/graph/types";
import { eventBus } from "../core/eventBus";
import { logError, logInfo } from "../core/logger";
import { ensureModel as defaultEnsureModel } from "./semanticModel";
import type {
  SemanticWorkerRequest,
  SemanticWorkerResponse,
} from "./semanticIndexWorker";

/** The slice of `GraphDatabase` the service reads (services can't import features). */
export interface SemanticDocSource {
  getAllDocuments(): Array<{ path: string }>;
  getDocumentHash(relativePath: string): string | null;
}

export interface EmbedClient {
  embed(texts: string[]): Promise<Float32Array[]>;
  dispose(): void;
}

export interface SemanticIndexDeps {
  getFolders(): string[];
  getDatabase(workspacePath: string): SemanticDocSource | undefined;
  readFile(absolutePath: string): Promise<string>;
  ensureModel(options: {
    onProgress: (downloaded: number, total: number) => void;
    signal: AbortSignal;
  }): Promise<string>;
  createEmbedClient(modelDir: string): EmbedClient;
  /** Subscribes to `graph:reindexed`; returns the unsubscribe. */
  onBus(listener: (workspacePath: string) => void): () => void;
  /** Graph snapshot and bodies for queries; undefined when not built. */
  loadGraph?(
    workspacePath: string,
  ): { graph: GraphSnapshot; bodies: Record<string, string> } | undefined;
  debounceMs?: number;
}

export interface SemanticQueryOptions {
  workspaces?: string[];
  limit?: number;
  expand?: boolean;
}

export interface SemanticQueryResult extends SemanticSearchResult {
  workspacePath: string;
}

export interface SemanticIndexService {
  start(): Promise<void>;
  stop(): Promise<void>;
  rebuild(): Promise<void>;
  deleteIndex(): Promise<void>;
  getStatus(): SemanticIndexStatus;
  onDidChange(listener: (status: SemanticIndexStatus) => void): () => void;
  query(
    text: string,
    options?: SemanticQueryOptions,
  ): Promise<{
    results: SemanticQueryResult[];
    staleFiles: number;
    note?: string;
  }>;
  /** The semantic folder of the first open folder, for "Open folder". */
  revealFolder(): string | undefined;
}

const SCOPE = "semanticIndex";
const BATCH_SIZE = 16;
const WRITE_EVERY_FILES = 200;
const DEFAULT_DEBOUNCE_MS = 5000;
const MARKDOWN_RE = /\.(md|markdown)$/i;

class SyncCancelled extends Error {}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function isCompatible(index: SemanticIndex | null): index is SemanticIndex {
  if (!index) return false;
  const m = index.manifest;
  return (
    m.model === SEMANTIC_MODEL.id &&
    m.revision === SEMANTIC_MODEL.revision &&
    m.dimensions === SEMANTIC_MODEL.dimensions &&
    m.chunkerVersion === CHUNKER_VERSION
  );
}

interface FolderSync {
  running?: Promise<void>;
  queued: boolean;
}

interface FolderStats {
  files: number;
  chunks: number;
  sizeBytes: number;
  updatedAt?: string;
}

export function createSemanticIndexService(
  deps: SemanticIndexDeps,
): SemanticIndexService {
  const dims = SEMANTIC_MODEL.dimensions;
  const listeners = new Set<(status: SemanticIndexStatus) => void>();
  const syncs = new Map<string, FolderSync>();
  const stats = new Map<string, FolderStats>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  let phase: SemanticIndexStatus["phase"] = "off";
  let progress: Partial<SemanticIndexStatus> = {};
  let error: string | undefined;
  let started = false;
  let controller: AbortController | undefined;
  let client: EmbedClient | undefined;
  let modelDir: string | undefined;
  let unsubscribeBus: (() => void) | undefined;
  let startPromise: Promise<void> | undefined;

  function getStatus(): SemanticIndexStatus {
    let files = 0;
    let chunks = 0;
    let sizeBytes = 0;
    let updatedAt: string | undefined;
    for (const s of stats.values()) {
      files += s.files;
      chunks += s.chunks;
      sizeBytes += s.sizeBytes;
      if (s.updatedAt && (!updatedAt || s.updatedAt > updatedAt)) {
        updatedAt = s.updatedAt;
      }
    }
    return {
      phase,
      ...progress,
      files,
      chunks,
      sizeBytes,
      model: SEMANTIC_MODEL.id,
      ...(updatedAt ? { updatedAt } : {}),
      ...(error ? { error } : {}),
    };
  }

  function emit(): void {
    const status = getStatus();
    for (const l of listeners) l(status);
  }

  function setPhase(
    next: SemanticIndexStatus["phase"],
    extra: Partial<SemanticIndexStatus> = {},
  ): void {
    phase = next;
    progress = extra;
    if (next !== "error") error = undefined;
    emit();
  }

  function refreshStats(ws: string): void {
    const dir = semanticDir(ws);
    const index = readSemanticIndex(dir);
    stats.set(ws, {
      files: index?.manifest.files ?? 0,
      chunks: index?.manifest.chunks ?? 0,
      sizeBytes: semanticIndexSizeBytes(dir),
      updatedAt: index?.manifest.indexedAt,
    });
  }

  async function getClient(signal?: AbortSignal): Promise<EmbedClient> {
    if (client) return client;
    modelDir ??= await deps.ensureModel({
      onProgress: () => undefined,
      signal: signal ?? new AbortController().signal,
    });
    client ??= deps.createEmbedClient(modelDir);
    return client;
  }

  async function syncFolder(ws: string, signal: AbortSignal): Promise<void> {
    const db = deps.getDatabase(ws);
    if (!db) return;
    const dir = semanticDir(ws);
    const stored = readSemanticIndex(dir);
    const old = isCompatible(stored) ? stored : null;
    const generation = stored?.manifest.generation ?? 0;

    const current = new Map<string, string | null>();
    for (const doc of db.getAllDocuments()) {
      if (MARKDOWN_RE.test(doc.path)) {
        current.set(doc.path, db.getDocumentHash(doc.path));
      }
    }

    const rows: SemanticChunkRow[] = [];
    const vectors: Float32Array[] = [];
    const clean = new Set<string>();
    if (old) {
      old.rows.forEach((row, i) => {
        const hash = current.get(row.path);
        if (hash && hash === row.hash) {
          rows.push(row);
          vectors.push(old.vectors.subarray(i * dims, (i + 1) * dims));
          clean.add(row.path);
        }
      });
    }
    const dirty = [...current.keys()].filter((p) => !clean.has(p));
    const droppedRows = (old?.rows.length ?? 0) - rows.length;
    if (dirty.length === 0 && droppedRows === 0 && old) {
      refreshStats(ws);
      return;
    }

    let gen = generation;
    const write = () => {
      const flat = new Float32Array(vectors.length * dims);
      vectors.forEach((v, i) => flat.set(v, i * dims));
      gen = writeSemanticIndex(dir, { rows, vectors: flat }, gen).generation;
      refreshStats(ws);
    };

    setPhase("indexing", { indexDone: 0, indexTotal: dirty.length });
    const embedder = await getClient(signal);
    let done = 0;
    for (const rel of dirty) {
      if (signal.aborted) throw new SyncCancelled();
      let content: string;
      try {
        content = await deps.readFile(path.join(ws, rel));
      } catch {
        done++;
        continue;
      }
      const hash =
        current.get(rel) ??
        crypto.createHash("sha256").update(content, "utf8").digest("hex");
      const chunks = chunkMarkdown(content);
      for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
        if (signal.aborted) throw new SyncCancelled();
        const batch = chunks.slice(i, i + BATCH_SIZE);
        const out = await embedder.embed(batch.map((c) => c.text));
        if (signal.aborted) throw new SyncCancelled();
        batch.forEach((c, j) => {
          rows.push({
            path: rel,
            headerPath: c.headerPath,
            start: c.start,
            end: c.end,
            hash,
            kind: "markdown",
          });
          vectors.push(out[j]);
        });
      }
      done++;
      setPhase("indexing", { indexDone: done, indexTotal: dirty.length });
      if (done % WRITE_EVERY_FILES === 0) write();
    }
    write();
  }

  function requestSync(ws: string): Promise<void> {
    const state = syncs.get(ws) ?? { queued: false };
    syncs.set(ws, state);
    if (state.running) {
      state.queued = true;
      return state.running;
    }
    const run = async (): Promise<void> => {
      const signal = controller?.signal;
      if (!signal || signal.aborted) return;
      try {
        await syncFolder(ws, signal);
        if (started && !signal.aborted) setPhase("ready");
      } catch (err) {
        if (err instanceof SyncCancelled || signal.aborted) return;
        error = errorMessage(err);
        logError(SCOPE, `Sync failed for ${ws}: ${error}`);
        setPhase("error");
      }
    };
    state.running = (async () => {
      do {
        state.queued = false;
        await run();
      } while (state.queued && started);
      state.running = undefined;
    })();
    return state.running;
  }

  function onReindexed(ws: string): void {
    if (!started || !deps.getFolders().includes(ws)) return;
    const existing = timers.get(ws);
    if (existing) clearTimeout(existing);
    timers.set(
      ws,
      setTimeout(() => {
        timers.delete(ws);
        if (started && modelDir) void requestSync(ws);
      }, deps.debounceMs ?? DEFAULT_DEBOUNCE_MS),
    );
  }

  async function doStart(): Promise<void> {
    const signal = controller?.signal;
    if (!signal) return;
    try {
      setPhase("downloading", { downloadedBytes: 0, totalBytes: 0 });
      modelDir = await deps.ensureModel({
        signal,
        onProgress: (downloadedBytes, totalBytes) => {
          if (!signal.aborted) {
            setPhase("downloading", { downloadedBytes, totalBytes });
          }
        },
      });
    } catch (err) {
      if (signal.aborted) return;
      error = errorMessage(err);
      logError(SCOPE, `Model download failed: ${error}`);
      phase = "error";
      progress = {};
      emit();
      return;
    }
    if (signal.aborted) return;
    const folders = deps.getFolders();
    for (const ws of folders) refreshStats(ws);
    for (const ws of folders) {
      await requestSync(ws);
      if (signal.aborted || phase === "error") return;
    }
    if (started && !signal.aborted) setPhase("ready");
    logInfo(SCOPE, `Semantic index ready (${getStatus().chunks} chunks)`);
  }

  async function start(): Promise<void> {
    if (started) return startPromise;
    started = true;
    controller = new AbortController();
    unsubscribeBus ??= deps.onBus(onReindexed);
    startPromise = doStart();
    return startPromise;
  }

  async function haltSyncs(): Promise<void> {
    controller?.abort();
    for (const t of timers.values()) clearTimeout(t);
    timers.clear();
    const running = [...syncs.values()]
      .map((s) => s.running)
      .filter((p): p is Promise<void> => !!p);
    await Promise.allSettled([...running, startPromise]);
  }

  async function stop(): Promise<void> {
    started = false;
    await haltSyncs();
    unsubscribeBus?.();
    unsubscribeBus = undefined;
    client?.dispose();
    client = undefined;
    modelDir = undefined;
    setPhase("off");
  }

  async function rebuild(): Promise<void> {
    const wasStarted = started;
    started = false;
    await haltSyncs();
    for (const ws of deps.getFolders()) {
      deleteSemanticIndex(semanticDir(ws));
      refreshStats(ws);
    }
    if (wasStarted || phase !== "off") {
      startPromise = undefined;
      await start();
    } else {
      emit();
    }
  }

  async function deleteIndex(): Promise<void> {
    const wasStarted = started;
    if (wasStarted) {
      await haltSyncs();
      controller = new AbortController();
    }
    for (const ws of deps.getFolders()) {
      deleteSemanticIndex(semanticDir(ws));
      stats.delete(ws);
    }
    if (wasStarted && phase !== "error") setPhase("ready");
    else emit();
  }

  async function query(
    text: string,
    options: SemanticQueryOptions = {},
  ): Promise<{
    results: SemanticQueryResult[];
    staleFiles: number;
    note?: string;
  }> {
    const limit = Math.max(1, Math.floor(options.limit ?? 10));
    const embedder = await getClient();
    const [queryVector] = await embedder.embed([text]);
    const loadGraph = deps.loadGraph ?? defaultLoadGraph;
    const results: SemanticQueryResult[] = [];
    let staleFiles = 0;
    let note: string | undefined;
    for (const ws of options.workspaces ?? deps.getFolders()) {
      const index = readSemanticIndex(semanticDir(ws));
      if (!isCompatible(index)) continue;
      const loaded = loadGraph(ws);
      if (!loaded) continue;
      const out = semanticSearch({
        ...loaded,
        index,
        queryVector,
        query: text,
        limit,
        expand: options.expand,
        readBody: diskBodyReader(ws),
      });
      if (out.note) note = out.note;
      staleFiles += out.staleFiles;
      for (const r of out.results) results.push({ ...r, workspacePath: ws });
    }
    results.sort((a, b) => b.score - a.score);
    return {
      results: results.slice(0, limit),
      staleFiles,
      ...(note ? { note } : {}),
    };
  }

  return {
    start,
    stop,
    rebuild,
    deleteIndex,
    getStatus,
    onDidChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    query,
    revealFolder() {
      const first = deps.getFolders()[0];
      return first ? semanticDir(first) : undefined;
    },
  };
}

function defaultLoadGraph(
  ws: string,
): { graph: GraphSnapshot; bodies: Record<string, string> } | undefined {
  try {
    return {
      graph: readGraphSnapshot(resolveGraphJsonPath(ws)),
      bodies: readSearchBodies(resolveSearchJsonPath(ws)),
    };
  } catch {
    return undefined;
  }
}

// ── Worker client ────────────────────────────────────────────────────────────

const IDLE_TERMINATE_MS = 60_000;

export function semanticWorkerThreads(): number {
  return Math.min(4, Math.max(1, Math.floor(os.cpus().length / 2)));
}

/**
 * Embeds through dist/semantic-worker.js. The worker is spawned on the first
 * job and terminated 60 s after the last one, and on `dispose()`.
 */
export function createWorkerEmbedClient(options: {
  workerPath: string;
  modelDir: string;
  wasmDir: string;
  threads: number;
}): EmbedClient {
  let worker: Worker | undefined;
  let ready: Promise<void> | undefined;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let nextId = 1;
  const pending = new Map<
    number,
    { resolve: (v: Float32Array[]) => void; reject: (e: Error) => void }
  >();

  function terminate(): void {
    if (idle) clearTimeout(idle);
    idle = undefined;
    const w = worker;
    worker = undefined;
    ready = undefined;
    void w?.terminate();
  }

  function failAll(err: Error): void {
    for (const p of pending.values()) p.reject(err);
    pending.clear();
  }

  function spawn(): Promise<void> {
    const w = new Worker(options.workerPath);
    worker = w;
    ready = new Promise<void>((resolve, reject) => {
      w.on("message", (msg: SemanticWorkerResponse) => {
        if (msg.type === "ready") {
          resolve();
        } else if (msg.type === "vectors") {
          const p = pending.get(msg.id);
          pending.delete(msg.id);
          const flat = new Float32Array(msg.buffer);
          const n = msg.dims > 0 ? flat.length / msg.dims : 0;
          p?.resolve(
            Array.from({ length: n }, (_, i) =>
              flat.slice(i * msg.dims, (i + 1) * msg.dims),
            ),
          );
        } else if (msg.id !== undefined) {
          const p = pending.get(msg.id);
          pending.delete(msg.id);
          p?.reject(new Error(msg.message));
        } else {
          reject(new Error(msg.message));
        }
      });
      w.on("error", (err) => {
        reject(err);
        failAll(err);
        if (worker === w) terminate();
      });
      w.on("exit", (code) => {
        if (worker === w) {
          worker = undefined;
          ready = undefined;
        }
        if (pending.size > 0) {
          failAll(new Error(`Semantic worker exited with code ${code}`));
        }
      });
    });
    const init: SemanticWorkerRequest = {
      type: "init",
      modelDir: options.modelDir,
      wasmDir: options.wasmDir,
      threads: options.threads,
    };
    w.postMessage(init);
    return ready;
  }

  return {
    async embed(texts) {
      if (idle) clearTimeout(idle);
      await (ready ?? spawn());
      const id = nextId++;
      const result = new Promise<Float32Array[]>((resolve, reject) =>
        pending.set(id, { resolve, reject }),
      );
      const msg: SemanticWorkerRequest = { type: "embed", id, texts };
      worker?.postMessage(msg);
      try {
        return await result;
      } finally {
        if (pending.size === 0) {
          idle = setTimeout(terminate, IDLE_TERMINATE_MS);
          idle.unref?.();
        }
      }
    },
    dispose: terminate,
  };
}

/** Real dependencies; the activator supplies folders and graph databases. */
export function createDefaultSemanticIndexService(options: {
  extensionPath: string;
  getFolders: () => string[];
  getDatabase: (workspacePath: string) => SemanticDocSource | undefined;
}): SemanticIndexService {
  const dist = path.join(options.extensionPath, "dist");
  return createSemanticIndexService({
    getFolders: options.getFolders,
    getDatabase: options.getDatabase,
    readFile: (p) => fs.readFile(p, "utf8"),
    ensureModel: (o) =>
      defaultEnsureModel({ ...o, extensionPath: options.extensionPath }),
    createEmbedClient: (modelDir) =>
      createWorkerEmbedClient({
        workerPath: path.join(dist, "semantic-worker.js"),
        modelDir,
        wasmDir: path.join(dist, "vendor", "ort"),
        threads: semanticWorkerThreads(),
      }),
    onBus: (listener) =>
      eventBus.on("graph:reindexed", (e) => listener(e.workspacePath)),
  });
}

let activeService: SemanticIndexService | undefined;

/** Set by the semantic activator; read by the LM tool (spec 165 phase 4). */
export function setSemanticIndexService(
  service: SemanticIndexService | undefined,
): void {
  activeService = service;
}

export function getSemanticIndexService(): SemanticIndexService | undefined {
  return activeService;
}
