/** @jest-environment node */
/**
 * Deterministic Jest sharding: same suite names and shard count give the same
 * buckets on every machine; every suite lands in exactly one shard.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const lib = createRequire(__filename)(
  path.join(REPO, "harness/lib/gateShard.js"),
) as {
  hashSuite(name: string): string;
  shardFor(name: string, count: number): number;
  parseShard(value: string): { index: number; count: number };
  assignShards(suites: string[], count: number): string[][];
  suitesForShard(suites: string[], index: number, count: number): string[];
};

const SUITES = [
  "src/a.test.ts",
  "harness/tests/b.test.ts",
  "src/core/c.test.ts",
  "src/core/d.test.ts",
  "src/webview/e.test.ts",
];

describe("gate shard assignment", () => {
  it("assigns fixed suite names to stable shards", () => {
    expect(lib.shardFor("src/a.test.ts", 3)).toBe(1);
    expect(lib.shardFor("harness/tests/b.test.ts", 3)).toBe(3);
    expect(lib.shardFor("src/core/c.test.ts", 3)).toBe(2);
    expect(lib.shardFor("src/a.test.ts", 7)).toBe(2);
    expect(lib.shardFor("src\\a.test.ts", 3)).toBe(1);
    expect(lib.hashSuite("src/a.test.ts")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("keeps every suite in exactly one bucket and ignores input order", () => {
    for (const count of [1, 2, 3, 7]) {
      const buckets = lib.assignShards(SUITES, count);
      expect(buckets).toHaveLength(count);
      const flattened = buckets.flat().sort();
      expect(flattened).toEqual([...SUITES].sort());
      expect(buckets.flat()).toHaveLength(new Set(SUITES).size);
      const reversed = lib.assignShards([...SUITES].reverse(), count);
      expect(reversed).toEqual(buckets);
      for (let i = 0; i < count; i++) {
        expect(lib.suitesForShard(SUITES, i + 1, count)).toEqual(buckets[i]);
      }
    }
  });

  it("deduplicates suites and sorts each shard", () => {
    const buckets = lib.assignShards([...SUITES, ...SUITES], 2);
    for (const bucket of buckets) {
      expect([...bucket].sort()).toEqual(bucket);
    }
    expect(buckets.flat().sort()).toEqual([...SUITES].sort());
  });

  it("parses valid shard arguments and rejects invalid ones", () => {
    expect(lib.parseShard("2/5")).toEqual({ index: 2, count: 5 });
    for (const bad of [
      "0/2",
      "3/2",
      "1/0",
      "1",
      "a/b",
      "1/2/3",
      "1/999999999999",
    ]) {
      expect(() => lib.parseShard(bad)).toThrow();
    }
    expect(() => lib.shardFor("src/a.test.ts", 0)).toThrow();
    expect(() => lib.suitesForShard(SUITES, 4, 3)).toThrow();
  });

  it("exits 2 on an invalid --shard before discovering suites", () => {
    const result = spawnSync(
      process.execPath,
      [path.join(REPO, "harness/bin/gate-shard.js"), "--shard", "0/2"],
      { cwd: REPO, encoding: "utf8" },
    );
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("shard index");
  });

  it("prints a JSON summary for an empty shard without invoking Jest", () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), "gate-shard-empty-"));
    spawnSync("git", ["init", "-q", repo], { encoding: "utf8" });
    const result = spawnSync(
      process.execPath,
      [path.join(REPO, "harness/bin/gate-shard.js"), "--shard", "1/2"],
      { cwd: repo, encoding: "utf8" },
    );
    fs.rmSync(repo, { recursive: true, force: true });
    expect(result.status).toBe(0);
    const summary = JSON.parse(result.stdout) as {
      shard: string;
      totalSuites: number;
      selectedSuites: number;
      suites: string[];
      exitCode: number;
      ok: boolean;
      durationMs: number;
    };
    expect(summary).toMatchObject({
      shard: "1/2",
      totalSuites: 0,
      selectedSuites: 0,
      suites: [],
      exitCode: 0,
      ok: true,
      durationMs: 0,
    });
  });
});
