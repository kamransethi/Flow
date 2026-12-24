/**
 * Full-text bodies + the FlexSearch index over them, and the one workspace
 * search (`search`), shared by the host's GraphDatabase and the MCP / LM
 * tools (ADR 0003). vscode-free: FlexSearch is pure JS and bundles into the
 * MCP server.
 *
 * This class owns both the body map and the index so the two can never
 * drift apart.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { Document: FlexDocument } = require("flexsearch") as {
  Document: new (opts: Record<string, unknown>) => FlexIndex;
};

interface FlexIndex {
  add(doc: Record<string, unknown>): void;
  remove(id: string): void;
  search(
    q: string,
    limit: number,
    opts?: Record<string, unknown>,
  ): Array<{ result: Array<string | { id: string }> }>;
}

export interface IndexedBody {
  title: string;
  body: string;
}

export interface SearchHit {
  path: string;
  title: string;
  snippet: string;
}

/** A ~280-char window around the first query term, or the body's start. */
export function extractSnippet(body: string, query: string): string {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const lower = body.toLowerCase();
  let bestIdx = -1;
  for (const term of terms) {
    const idx = lower.indexOf(term);
    if (idx !== -1) {
      bestIdx = idx;
      break;
    }
  }
  if (bestIdx === -1)
    return body.slice(0, 200) + (body.length > 200 ? "..." : "");
  const start = Math.max(0, bestIdx - 80);
  const end = Math.min(body.length, bestIdx + 200);
  return (
    (start > 0 ? "..." : "") +
    body.slice(start, end) +
    (end < body.length ? "..." : "")
  );
}

export class GraphSearchIndex {
  private bodies = new Map<string, IndexedBody>();
  private index: FlexIndex | null = null;
  /** Bumped by every (re)build or clear so a stale rebuildAsync() stops. */
  private generation = 0;
  private indexing = false;

  /** Record a body without indexing it (bulk load; call rebuild() after). */
  load(docPath: string, title: string, body: string): void {
    this.bodies.set(docPath, { title, body });
  }

  /** Record and (re)index one document's body. */
  set(docPath: string, title: string, body: string): void {
    this.bodies.set(docPath, { title, body });
    if (this.index) {
      try {
        this.index.remove(docPath);
      } catch {
        /* ignore */
      }
      try {
        this.index.add({ path: docPath, title, body });
      } catch {
        /* ignore */
      }
    }
  }

  remove(docPath: string): void {
    this.bodies.delete(docPath);
    if (this.index) {
      try {
        this.index.remove(docPath);
      } catch {
        /* ignore */
      }
    }
  }

  /** Drop every body and the index (search returns nothing until rebuild()). */
  clear(): void {
    this.generation++;
    this.indexing = false;
    this.bodies.clear();
    this.index = null;
  }

  /** True while rebuildAsync() is still adding documents. */
  isIndexing(): boolean {
    return this.indexing;
  }

  private static createIndex(): FlexIndex {
    return new FlexDocument({
      document: { id: "path", index: ["title", "body"] },
      tokenize: "forward",
    });
  }

  /**
   * Re-create the index in batches, yielding to the event loop between
   * batches so the extension host stays responsive. search() returns []
   * until it finishes; set()/remove() during the build go into the new index.
   */
  async rebuildAsync(batchSize = 50): Promise<void> {
    const gen = ++this.generation;
    this.indexing = true;
    const index = GraphSearchIndex.createIndex();
    this.index = index;
    const paths = Array.from(this.bodies.keys());
    for (let i = 0; i < paths.length; i += batchSize) {
      if (i > 0) await new Promise<void>((r) => setImmediate(r));
      if (gen !== this.generation) return;
      for (const docPath of paths.slice(i, i + batchSize)) {
        const data = this.bodies.get(docPath);
        if (!data) continue;
        try {
          index.remove(docPath);
          index.add({ path: docPath, title: data.title, body: data.body });
        } catch {
          /* skip */
        }
      }
    }
    if (gen === this.generation) this.indexing = false;
  }

  /** Re-create the index from the recorded bodies. */
  rebuild(): void {
    this.generation++;
    this.indexing = false;
    this.index = GraphSearchIndex.createIndex();
    for (const [docPath, data] of this.bodies.entries()) {
      try {
        this.index.add({ path: docPath, title: data.title, body: data.body });
      } catch {
        /* skip */
      }
    }
  }

  get(docPath: string): IndexedBody | undefined {
    return this.bodies.get(docPath);
  }

  entries(): IterableIterator<[string, IndexedBody]> {
    return this.bodies.entries();
  }

  /**
   * THE workspace search, shared by the editor's QuickPick and the MCP /
   * Language Model tools (ADR 0003): FlexSearch's ranked word-prefix match
   * (title hits before body hits), falling back to a case-insensitive
   * substring match of every term in the title or body when it finds
   * nothing — which also covers terms split across title and body, and
   * matches inside words ("auth" in "oauth"), that FlexSearch misses.
   */
  search(query: string, limit: number): SearchHit[] {
    return this.searchPage(query, limit).results;
  }

  /** Full result count before paging, plus the requested page. */
  searchPage(
    query: string,
    limit: number,
    offset = 0,
  ): { total: number; results: SearchHit[] } {
    const q = query.trim();
    if (!q || this.indexing || this.bodies.size === 0) {
      return { total: 0, results: [] };
    }
    let paths: string[];
    try {
      paths = this.searchPaths(q, this.bodies.size);
    } catch {
      paths = [];
    }
    if (paths.length === 0) paths = this.substringMatches(q, this.bodies.size);
    const page = paths.slice(offset, offset + limit);
    return {
      total: paths.length,
      results: page.map((p) => {
        const doc = this.bodies.get(p);
        return {
          path: p,
          title: doc?.title ?? "",
          snippet: doc ? extractSnippet(doc.body, q) : "",
        };
      }),
    };
  }

  private substringMatches(query: string, limit: number): string[] {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const out: string[] = [];
    for (const [docPath, { title, body }] of this.bodies) {
      const t = title.toLowerCase();
      const b = body.toLowerCase();
      if (terms.every((term) => t.includes(term) || b.includes(term))) {
        out.push(docPath);
        if (out.length >= limit) break;
      }
    }
    return out;
  }

  /**
   * Matching document paths in FlexSearch rank order, de-duplicated across
   * the title/body field groups. `limit` bounds FlexSearch's per-field
   * result count; the caller applies the final cap (it skips stale paths).
   */
  searchPaths(query: string, limit: number): string[] {
    if (!query.trim() || !this.index) return [];
    const raw = this.index.search(query, limit, { enrich: true });
    const seen = new Set<string>();
    const paths: string[] = [];
    for (const fr of raw) {
      for (const item of fr.result ?? []) {
        const docPath =
          typeof item === "object" ? (item as { id: string }).id : String(item);
        if (seen.has(docPath)) continue;
        seen.add(docPath);
        paths.push(docPath);
      }
    }
    return paths;
  }
}
