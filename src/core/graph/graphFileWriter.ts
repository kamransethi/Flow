/**
 * Write ordering for graph.json + search.json, for GraphDatabase.
 *
 * Every write snapshots state under a new generation number and writes to
 * its own temp files. Publishing (the two renames) is synchronous and is
 * skipped when a newer write has already landed, so a slow async flush can
 * never overwrite a newer saveNow(), and graph.json/search.json are always
 * swapped together. A save requested while an async flush is running is
 * queued and re-run, never dropped.
 */

import * as fs from "fs";

function removeQuietly(filePath: string): void {
  try {
    fs.rmSync(filePath, { force: true });
  } catch {
    // Best-effort cleanup of an abandoned temp file.
  }
}

export interface GraphFiles {
  graph: string;
  search: string;
}

/** File contents; `search: null` means "no search.json" (deleted on publish). */
export interface GraphContents {
  graph: string;
  search: string | null;
}

export class GraphFileWriter {
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private flushPromise: Promise<void> | null = null;
  private flushRequested = false;
  private writeGeneration = 0;
  private committedGeneration = 0;
  private tempCounter = 0;

  /**
   * @param files      Target paths, read at write time (they change on open()).
   * @param serialize  Current state as the two files' contents.
   * @param isOpen     False before open() and after close() — no writes then.
   */
  constructor(
    private readonly files: () => GraphFiles,
    private readonly serialize: () => GraphContents,
    private readonly isOpen: () => boolean,
    private readonly onError: (message: string) => void = () => {},
  ) {}

  private snapshotForWrite(): {
    gen: number;
    graph: string;
    search: string | null;
  } {
    const { graph, search } = this.serialize();
    return { gen: ++this.writeGeneration, graph, search };
  }

  private tempPathFor(target: string): string {
    return `${target}.${process.pid}.${++this.tempCounter}.tmp`;
  }

  private publish(gen: number, tmpG: string, tmpS: string): void {
    if (gen <= this.committedGeneration) {
      removeQuietly(tmpG);
      removeQuietly(tmpS);
      return;
    }
    fs.renameSync(tmpG, this.files().graph);
    if (fs.existsSync(tmpS)) fs.renameSync(tmpS, this.files().search);
    // Full-text search off: search.json is a regenerable cache, remove it.
    else fs.rmSync(this.files().search, { force: true });
    this.committedGeneration = gen;
  }

  /** Write synchronously now. */
  flushSync(): void {
    if (!this.isOpen()) return;
    const tmpG = this.tempPathFor(this.files().graph);
    const tmpS = this.tempPathFor(this.files().search);
    try {
      const snap = this.snapshotForWrite();
      fs.writeFileSync(tmpG, snap.graph, "utf-8");
      if (snap.search !== null) fs.writeFileSync(tmpS, snap.search, "utf-8");
      this.publish(snap.gen, tmpG, tmpS);
      // The newest in-memory state is now on disk; a queued async re-run
      // would only rewrite the same data.
      this.flushRequested = false;
    } catch (err) {
      removeQuietly(tmpG);
      removeQuietly(tmpS);
      this.onError(
        `Failed to save graph JSON: ${err instanceof Error ? err.message : err}`,
      );
    }
  }

  private async writeOnceAsync(): Promise<void> {
    const tmpG = this.tempPathFor(this.files().graph);
    const tmpS = this.tempPathFor(this.files().search);
    try {
      const snap = this.snapshotForWrite();
      await fs.promises.writeFile(tmpG, snap.graph, "utf-8");
      if (snap.search !== null) {
        await fs.promises.writeFile(tmpS, snap.search, "utf-8");
      }
      this.publish(snap.gen, tmpG, tmpS);
    } catch (err) {
      removeQuietly(tmpG);
      removeQuietly(tmpS);
      this.onError(
        `Failed to save graph JSON (async): ${err instanceof Error ? err.message : err}`,
      );
    }
  }

  /**
   * Persist asynchronously. Resolves once a write that includes every change
   * made before this call has been published.
   */
  flushAsync(): Promise<void> {
    if (!this.isOpen()) return Promise.resolve();
    if (this.flushPromise) {
      this.flushRequested = true;
      return this.flushPromise;
    }
    this.flushPromise = (async () => {
      try {
        do {
          this.flushRequested = false;
          await this.writeOnceAsync();
        } while (this.flushRequested && this.isOpen());
      } finally {
        this.flushPromise = null;
      }
    })();
    return this.flushPromise;
  }

  /** Debounced async save (2 s). */
  scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.flushAsync();
    }, 2000);
  }

  /** Cancel any pending debounced save. */
  cancelScheduled(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
  }

  /** Cancel the debounced save and write synchronously now. */
  saveNow(): void {
    this.cancelScheduled();
    this.flushSync();
  }
}
