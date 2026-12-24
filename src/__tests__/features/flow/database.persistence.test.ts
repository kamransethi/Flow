/** @jest-environment node */
/**
 * GraphDatabase persistence ordering — regression tests for the graph.json /
 * search.json save race.
 *
 * Bug: `_flushToDiskAsync` returned early when a flush was already in
 * progress, silently dropping that save request, and `saveNow` wrote the same
 * fixed `.tmp` paths synchronously while an async flush could be mid-write.
 * Both let the on-disk graph lag behind (or regress past) in-memory state.
 */

import { describe, it, expect, afterAll } from "@jest/globals";
import * as os from "os";
import * as path from "path";
import * as fs from "fs";
// Full-text search is opt-in (spec 172 B1); these tests exercise it on.
jest.mock("../../../config/extensionConfig", () => {
  const actual = jest.requireActual<
    typeof import("../../../config/extensionConfig")
  >("../../../config/extensionConfig");
  return {
    ...actual,
    getExtensionConfig: () => ({
      ...actual.getExtensionConfig(),
      indexerFullTextSearch: true,
    }),
  };
});
import { GraphDatabase } from "../../../core/graph/database";
import {
  resolveGraphJsonPath,
  resolveSearchJsonPath,
} from "../../../core/graph/storagePaths";

const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "flow-db-persist-"));

afterAll(() => {
  fs.rmSync(TMP_ROOT, { recursive: true, force: true });
});

async function openFreshDb(): Promise<{ db: GraphDatabase; ws: string }> {
  const ws = fs.mkdtempSync(path.join(TMP_ROOT, "ws-"));
  const db = new GraphDatabase({
    getConfig: () => ({ fullTextSearch: true, linkGuardianIgnore: "" }),
  });
  await db.open(ws);
  return { db, ws };
}

function persistedGraph(ws: string): string {
  return fs.readFileSync(resolveGraphJsonPath(ws), "utf-8");
}

describe("GraphDatabase persistence ordering", () => {
  it("does not drop a save requested while a flush is in flight", async () => {
    const { db, ws } = await openFreshDb();
    db.upsertDocument("notes/a.md", "A", "h-a");
    const first = db.flushAsync();
    // Mutate and request another save before the first flush has finished.
    db.upsertDocument("notes/b.md", "B", "h-b");
    const second = db.flushAsync();
    await Promise.all([first, second]);

    expect(persistedGraph(ws)).toContain("notes/b.md");
  });

  it("an in-flight async flush never overwrites a newer saveNow", async () => {
    const { db, ws } = await openFreshDb();
    db.upsertDocument("notes/a.md", "A", "h-a");
    const inFlight = db.flushAsync(); // snapshot taken without notes/b.md
    db.upsertDocument("notes/b.md", "B", "h-b");
    db.saveNow(); // newest state, written synchronously
    await inFlight;

    expect(persistedGraph(ws)).toContain("notes/b.md");
  });

  it("leaves no temp files behind after overlapping saves", async () => {
    const { db, ws } = await openFreshDb();
    db.upsertDocument("notes/a.md", "A", "h-a");
    const inFlight = db.flushAsync();
    db.upsertDocument("notes/b.md", "B", "h-b");
    db.saveNow();
    await inFlight;

    const dir = path.dirname(resolveGraphJsonPath(ws));
    expect(fs.readdirSync(dir).filter((f) => f.endsWith(".tmp"))).toEqual([]);
    expect(fs.existsSync(resolveSearchJsonPath(ws))).toBe(true);
  });
});
