/** @jest-environment node */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  createSnapshotCache,
  readSearchBodies,
} from "../../../core/graph/load";
import type { GraphSnapshot } from "../../../core/graph/types";

function graph(title: string): GraphSnapshot {
  return {
    meta: {
      version: 7,
      generator: "test",
      workspace: "/ws",
      generated: "2026-10-16T00:00:00Z",
      documentCount: 1,
      linkCount: 0,
      brokenLinkCount: 0,
      tagCount: 0,
      orphanCount: 1,
    },
    documents: {
      "a.md": {
        title,
        hash: "h",
        indexed: "2026-10-16T00:00:00Z",
        tags: [],
        properties: {},
        outgoing: [],
        incoming: [],
      },
    },
    tagIndex: {},
    orphans: ["a.md"],
    brokenLinks: [],
  };
}

let dir: string;
let paths: { graph: string; search: string };

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "graph-cache-"));
  paths = {
    graph: path.join(dir, "graph.json"),
    search: path.join(dir, "search.json"),
  };
  fs.writeFileSync(paths.graph, JSON.stringify(graph("First")));
  fs.writeFileSync(
    paths.search,
    JSON.stringify({ version: 3, documents: { "a.md": { body: "hello" } } }),
  );
});

afterEach(() => {
  jest.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("createSnapshotCache", () => {
  it("loads the graph and search bodies for a workspace", () => {
    const cache = createSnapshotCache(() => paths);
    const snap = cache.get("/ws");
    expect(snap.graph.documents["a.md"].title).toBe("First");
    expect(snap.bodies).toEqual({ "a.md": "hello" });
  });

  it("does not re-read or re-parse while neither file has changed", () => {
    // Regression: the LM tools re-read and re-parsed both JSON files on every
    // tool call, even back-to-back calls against an unchanged graph.
    const cache = createSnapshotCache(() => paths);
    const first = cache.get("/ws");
    const parse = jest.spyOn(JSON, "parse");
    expect(cache.get("/ws")).toBe(first);
    expect(parse).not.toHaveBeenCalled();
  });

  it("reloads after graph.json is rewritten", () => {
    const cache = createSnapshotCache(() => paths);
    cache.get("/ws");
    fs.writeFileSync(paths.graph, JSON.stringify(graph("Second")));
    const later = new Date(Date.now() + 5000);
    fs.utimesSync(paths.graph, later, later);
    expect(cache.get("/ws").graph.documents["a.md"].title).toBe("Second");
  });

  it("names the missing file when there is no graph yet", () => {
    fs.rmSync(paths.graph);
    const cache = createSnapshotCache(() => paths);
    expect(() => cache.get("/ws")).toThrow(paths.graph);
  });
});

describe("readSearchBodies", () => {
  it("returns no bodies when search.json is missing", () => {
    expect(readSearchBodies(path.join(dir, "nope.json"))).toEqual({});
  });
});

describe("createSnapshotCache bodies are lazy (spec 172 C.2/C.3)", () => {
  it("does not read search.json until bodies are used", () => {
    const cache = createSnapshotCache(() => paths);
    const snap = cache.get("/ws");
    // Changed after the graph loaded: only a lazy read can see this body.
    fs.writeFileSync(
      paths.search,
      JSON.stringify({ documents: { "a.md": { body: "later" } } }),
    );
    expect(snap.bodies).toEqual({ "a.md": "later" });
  });
});
