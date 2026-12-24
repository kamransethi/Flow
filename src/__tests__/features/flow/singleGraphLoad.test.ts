/** @jest-environment node */

/**
 * Spec 172 A1: the persisted graph loads once per workspace, in the
 * background, and announces itself with `flow:graph-ready`.
 */

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";

jest.mock("fs", () => {
  const actual = jest.requireActual<typeof import("fs")>("fs");
  return { ...actual, readFileSync: jest.fn(actual.readFileSync) };
});
jest.mock("../../../features/flow/flowIndexer", () => ({
  scheduleBackgroundReindex: jest.fn(),
  fullIndex: jest.fn(() => Promise.resolve()),
}));
jest.mock("../../../features/flow/flowIndexService", () => ({
  flowIndexService: {
    ensureWatching: jest.fn(),
    stopWatching: jest.fn(),
    handleRename: jest.fn(),
    dispose: jest.fn(),
  },
}));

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
  initialize,
  initializeForWikilinks,
  deactivate,
} from "../../../features/flow/flowInit";
import {
  graphReady,
  getOrOpenGraph,
  forgetGraphLoad,
  _state,
} from "../../../features/flow/flowState";
import { eventBus } from "../../../core/eventBus";
import {
  resolveGraphJsonPath,
  resolveSearchJsonPath,
} from "../../../core/graph/storagePaths";

function makeContext(): vscode.ExtensionContext {
  return { subscriptions: [] } as unknown as vscode.ExtensionContext;
}

function setWorkspace(dir: string | null): void {
  const ws = vscode.workspace as unknown as {
    workspaceFolders: Array<{ uri: { fsPath: string } }> | undefined;
  };
  ws.workspaceFolders = dir ? [{ uri: { fsPath: dir } }] : undefined;
}

describe("single graph load (spec 172 A1)", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-a1-"));
  });

  afterEach(() => {
    deactivate();
    _state.currentWorkspacePath = null;
    setWorkspace(null);
    jest.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("concurrent initialize + initializeForWikilinks open the graph once", async () => {
    setWorkspace(tmpDir);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const openSpy = jest
      .spyOn(GraphDatabase.prototype, "open")
      .mockImplementation(() => gate);
    jest.spyOn(GraphDatabase.prototype, "close").mockImplementation(() => {});
    jest.spyOn(GraphDatabase.prototype, "getDocumentCount").mockReturnValue(0);

    const a = initializeForWikilinks(makeContext());
    const b = initialize(makeContext());
    release();
    await Promise.all([a, b]);

    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(_state.database).toBeInstanceOf(GraphDatabase);
  });

  it("graphReady resolves and flow:graph-ready fires once the load ends", async () => {
    const seen: string[] = [];
    const unsub = eventBus.on("flow:graph-ready", (e) => {
      seen.push(e.workspacePath);
    });
    const ready = graphReady(tmpDir); // before any load has started
    let resolved = false;
    void ready.then(() => {
      resolved = true;
    });
    let release: (db: GraphDatabase) => void = () => undefined;
    const load = getOrOpenGraph(
      tmpDir,
      () =>
        new Promise<GraphDatabase>((r) => {
          release = r;
        }),
    );
    await Promise.resolve();
    expect(resolved).toBe(false);
    release(
      new GraphDatabase({
        getConfig: () => ({ fullTextSearch: true, linkGuardianIgnore: "" }),
      }),
    );
    await load;
    await ready;
    expect(resolved).toBe(true);
    expect(seen).toEqual([tmpDir]);
    unsub();
    forgetGraphLoad(tmpDir);
  });

  it("open() never reads graph.json or search.json synchronously", async () => {
    const graphPath = resolveGraphJsonPath(tmpDir);
    const searchPath = resolveSearchJsonPath(tmpDir);
    fs.mkdirSync(path.dirname(graphPath), { recursive: true });
    fs.writeFileSync(
      graphPath,
      JSON.stringify({
        meta: { version: 7, workspace: tmpDir },
        documents: {
          "a.md": {
            title: "Alpha",
            hash: "h",
            indexed: new Date().toISOString(),
            tags: [],
            properties: {},
            outgoing: [],
            incoming: [],
          },
        },
        tagIndex: {},
        orphans: [],
        brokenLinks: [],
      }),
    );
    fs.writeFileSync(
      searchPath,
      JSON.stringify({
        version: 3,
        documents: { "a.md": { body: "zebra crossing", chunks: [] } },
      }),
    );
    const readSpy = jest.mocked(fs.readFileSync);
    readSpy.mockClear();
    const db = new GraphDatabase({
      getConfig: () => ({ fullTextSearch: true, linkGuardianIgnore: "" }),
    });
    await db.open(tmpDir);
    const snapshotReads = readSpy.mock.calls.filter(
      ([p]) => p === graphPath || p === searchPath,
    );
    expect(snapshotReads).toHaveLength(0);
    expect(db.getDocumentByPath("a.md")).not.toBeNull();
    await db.whenSearchReady();
    expect(db.isIndexing()).toBe(false);
    expect(db.search("zebra").map((r) => r.path)).toEqual(["a.md"]);
    db.close();
  });
});
