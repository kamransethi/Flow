/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * searchBodyLoader — loads search.json bodies after GraphDatabase.open()
 * resolves and builds the FlexSearch index in batches (spec 172 A1), so the
 * extension host never blocks on full-text data.
 */

import type { SqlJsDatabase } from "./sqlEngine";
import type { GraphSearchIndex, IndexedBody } from "./searchIndex";
import {
  applySearchSnapshot,
  computeSearchSnapshot,
  importSearchSnapshot,
  readSearchSnapshotAsync,
} from "./graphJsonCodec";

export class SearchBodyLoader {
  private pending = false;
  private generation = 0;
  private loading: Promise<void> = Promise.resolve();

  constructor(
    private readonly index: GraphSearchIndex,
    private readonly sql: () => SqlJsDatabase | null,
    private readonly searchJsonPath: () => string,
    private readonly fullTextSearch: () => boolean,
    private readonly warn: (message: string) => void = () => {},
  ) {}

  private warnUnreadable(err: unknown): void {
    this.warn(
      `search.json unreadable — FTS will be empty: ${err instanceof Error ? err.message : err}`,
    );
  }

  /** Keep a body the indexer already stored (it is newer than search.json). */
  private accept(p: string, title: string, body: string): boolean {
    if (this.index.get(p)) return false;
    this.index.load(p, title, body);
    return true;
  }

  /**
   * Start loading bodies and building the index; returns at once. Nothing is
   * loaded while full-text search is off (spec 172 B1).
   */
  loadInBackground(): void {
    const gen = ++this.generation;
    if (!this.fullTextSearch()) {
      this.pending = false;
      this.loading = Promise.resolve();
      return;
    }
    this.pending = true;
    this.loading = (async () => {
      try {
        const json = await readSearchSnapshotAsync(this.searchJsonPath());
        if (gen !== this.generation || !this.pending) return;
        const sql = this.sql();
        if (json && sql) {
          applySearchSnapshot(sql, json, (p, t, b) => this.accept(p, t, b));
        }
      } catch (err) {
        this.warnUnreadable(err);
      }
      if (gen !== this.generation) return;
      this.pending = false;
      await this.index.rebuildAsync();
    })();
  }

  /** Abandon an in-flight load (close, clear, reload). */
  cancel(): void {
    this.generation++;
    this.pending = false;
  }

  /**
   * Bodies for a save. A save that lands before the background load read
   * search.json loads it synchronously first, so it never drops bodies.
   */
  bodiesForSave(): IterableIterator<[string, IndexedBody]> {
    const sql = this.sql();
    if (this.pending && sql) {
      this.pending = false;
      try {
        importSearchSnapshot(sql, this.searchJsonPath(), (p, t, b) =>
          this.accept(p, t, b),
        );
      } catch (err) {
        this.warnUnreadable(err);
      }
      void this.index.rebuildAsync();
    }
    return this.index.entries();
  }

  /** Abandon any load and drop every body (full-text search turned off). */
  clear(): void {
    this.cancel();
    this.index.clear();
  }

  /**
   * search.json contents for a save: v4, unindented; null (no file, an
   * existing one is deleted) while full-text search is off (spec 172 B1).
   */
  serializeForSave(): string | null {
    const sql = this.sql();
    if (!this.fullTextSearch() || !sql) return null;
    return JSON.stringify(computeSearchSnapshot(sql, this.bodiesForSave()));
  }

  /** Resolves once bodies are loaded and the index is built. */
  whenReady(): Promise<void> {
    return this.loading;
  }

  isIndexing(): boolean {
    return this.pending || this.index.isIndexing();
  }
}
