/**
 * @jest-environment node
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  createSemanticIndexService,
  type EmbedClient,
  type SemanticIndexDeps,
} from "../../services/semanticIndex";
import { readSemanticIndex, semanticDir } from "../../core/graph/semanticStore";
import { SEMANTIC_MODEL } from "../../shared/semanticModel";
import type { GraphSnapshot } from "../../core/graph/types";

const WS = "/fake/workspace";
const EMPTY_GRAPH = { documents: {} } as unknown as GraphSnapshot;
const DIMS = SEMANTIC_MODEL.dimensions;

interface World {
  files: Map<string, { content: string; hash: string }>;
  embedded: string[];
  bus?: (ws: string) => void;
  embedGate?: Promise<void>;
  ensureModelError?: Error;
  deps: SemanticIndexDeps;
}

function makeWorld(debounceMs = 10): World {
  const world: World = {
    files: new Map(),
    embedded: [],
    deps: undefined as unknown as SemanticIndexDeps,
  };
  const client: EmbedClient = {
    async embed(texts) {
      world.embedded.push(...texts);
      if (world.embedGate) await world.embedGate;
      return texts.map(() => {
        const v = new Float32Array(DIMS);
        v[0] = 1;
        return v;
      });
    },
    dispose: () => undefined,
  };
  world.deps = {
    getFolders: () => [WS],
    getDatabase: () => ({
      getAllDocuments: () => [...world.files.keys()].map((p) => ({ path: p })),
      getDocumentHash: (p) => world.files.get(p)?.hash ?? null,
    }),
    readFile: async (abs) => {
      const rel = path.relative(WS, abs).split(path.sep).join("/");
      const f = world.files.get(rel);
      if (!f) throw new Error(`missing ${rel}`);
      return f.content;
    },
    ensureModel: async () => {
      if (world.ensureModelError) throw world.ensureModelError;
      return "/fake/model";
    },
    createEmbedClient: () => client,
    onBus: (listener) => {
      world.bus = listener;
      return () => (world.bus = undefined);
    },
    debounceMs,
  };
  return world;
}

function put(world: World, rel: string, body: string, hash = body): void {
  world.files.set(rel, { content: `# ${rel}\n\n${body}\n`, hash });
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

let storage = "";
beforeEach(() => {
  storage = fs.mkdtempSync(path.join(os.tmpdir(), "semantic-index-"));
  process.env.FLOW_STORAGE_ROOT_OVERRIDE = storage;
});
afterEach(() => {
  delete process.env.FLOW_STORAGE_ROOT_OVERRIDE;
  fs.rmSync(storage, { recursive: true, force: true });
});

describe("semantic index service (spec 165)", () => {
  it("indexes Markdown only, then re-embeds only dirty files and drops deleted ones", async () => {
    const world = makeWorld();
    put(world, "a.md", "alpha");
    put(world, "b.md", "beta");
    world.files.set("c.txt", { content: "text", hash: "c" });
    const service = createSemanticIndexService(world.deps);
    await service.start();
    expect(service.getStatus()).toMatchObject({ phase: "ready", files: 2 });
    expect(world.embedded.some((t) => t.includes("alpha"))).toBe(true);
    expect(world.embedded.some((t) => t.includes("text"))).toBe(false);

    world.embedded = [];
    put(world, "a.md", "alpha two");
    world.files.delete("b.md");
    world.bus?.(WS);
    await wait(60);
    expect(world.embedded.length).toBeGreaterThan(0);
    expect(world.embedded.every((t) => t.includes("alpha two"))).toBe(true);
    const index = readSemanticIndex(semanticDir(WS));
    expect(new Set(index?.rows.map((r) => r.path))).toEqual(new Set(["a.md"]));
    expect(index?.vectors.length).toBe((index?.rows.length ?? 0) * DIMS);
    await service.stop();
  });

  it("coalesces bursts of graph:reindexed into one sync", async () => {
    const world = makeWorld(30);
    put(world, "a.md", "alpha");
    const service = createSemanticIndexService(world.deps);
    await service.start();
    world.embedded = [];
    put(world, "a.md", "one");
    world.bus?.(WS);
    put(world, "a.md", "two");
    world.bus?.(WS);
    put(world, "a.md", "three");
    world.bus?.(WS);
    await wait(100);
    expect(world.embedded.length).toBe(1);
    expect(world.embedded[0]).toContain("three");
    await service.stop();
  });

  it("stop cancels a sync mid-way and goes off", async () => {
    const world = makeWorld();
    for (let i = 0; i < 5; i++) put(world, `f${i}.md`, `body ${i}`);
    let release = () => undefined as void;
    world.embedGate = new Promise<void>((r) => (release = r));
    const service = createSemanticIndexService(world.deps);
    const started = service.start();
    await wait(20);
    expect(service.getStatus().phase).toBe("indexing");
    const stopped = service.stop();
    release();
    await Promise.all([started, stopped]);
    expect(service.getStatus().phase).toBe("off");
    expect(world.embedded.length).toBe(1);
    expect(readSemanticIndex(semanticDir(WS))).toBeNull();
  });

  it("rebuild re-embeds every file", async () => {
    const world = makeWorld();
    put(world, "a.md", "alpha");
    put(world, "b.md", "beta");
    const service = createSemanticIndexService(world.deps);
    await service.start();
    world.embedded = [];
    await service.rebuild();
    expect(world.embedded.length).toBe(2);
    expect(service.getStatus()).toMatchObject({ phase: "ready", files: 2 });
    await service.stop();
  });

  it("deleteIndex removes the files and reports 0 chunks while enabled", async () => {
    const world = makeWorld();
    put(world, "a.md", "alpha");
    const service = createSemanticIndexService(world.deps);
    await service.start();
    expect(fs.existsSync(semanticDir(WS))).toBe(true);
    await service.deleteIndex();
    expect(fs.existsSync(semanticDir(WS))).toBe(false);
    expect(service.getStatus()).toMatchObject({ phase: "ready", chunks: 0 });
    await service.stop();
  });

  it("goes to the error phase when the model download fails", async () => {
    const world = makeWorld();
    world.ensureModelError = new Error("HTTP 503 from model host");
    const service = createSemanticIndexService(world.deps);
    const seen: string[] = [];
    service.onDidChange((s) => seen.push(s.phase));
    await service.start();
    expect(service.getStatus()).toMatchObject({
      phase: "error",
      error: "HTTP 503 from model host",
    });
    expect(seen).toContain("downloading");
    await service.stop();
  });

  it("answers queries from the stored index", async () => {
    const world = makeWorld();
    put(world, "a.md", "alpha");
    world.deps.loadGraph = () => ({
      graph: EMPTY_GRAPH,
      bodies: {},
    });
    const service = createSemanticIndexService(world.deps);
    await service.start();
    world.embedded = [];
    const out = await service.query("alpha", { limit: 5 });
    expect(world.embedded).toEqual(["alpha"]);
    expect(out.results.map((r) => [r.path, r.workspacePath])).toEqual([
      ["a.md", WS],
    ]);
    expect(service.revealFolder()).toBe(semanticDir(WS));
    await service.stop();
  });
});
