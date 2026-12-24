/**
 * fullIndex resilience: one unparsable file must not abort the whole index,
 * and an outer failure must reset the progress phase so the UI stops spinning.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import type { GraphDatabase } from "../../../core/graph/database";

const mockParse = jest.fn();
jest.mock("../../../core/graph/indexer", () => ({
  parseDocumentFile: (content: string, relPath: string) =>
    mockParse(content, relPath),
  storeDocumentData: jest.fn(),
  indexDocumentContent: jest.fn(),
}));
jest.mock("../../../features/flow/gitIgnore", () => ({
  isPathGitIgnored: jest.fn(async () => false),
  checkPathsGitIgnored: jest.fn(async () => new Map()),
  findGitRoot: jest.fn(() => null),
}));
jest.mock("../../../core/logger", () => ({
  logWarn: jest.fn(),
  logError: jest.fn(),
  logInfo: jest.fn(),
}));

import { fullIndex } from "../../../features/flow/flowIndexer";
import { onWikilinkIndexChange } from "../../../features/flow/flowWikilinkQueries";
import { _state } from "../../../features/flow/flowState";
import { logWarn, logError } from "../../../core/logger";

function makeDb(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    begin: jest.fn(),
    commit: jest.fn(),
    saveNow: jest.fn(),
    clearAllDocuments: jest.fn(),
    resolveLinks: jest.fn(),
    pruneDeletedDocuments: jest.fn(() => 0),
    getDocumentIndexedAt: jest.fn(() => 0),
    getDocumentHash: jest.fn(() => null),
    upsertDocument: jest.fn(() => 1),
    ...overrides,
  };
}

describe("fullIndex resilience", () => {
  let dir: string;
  const findFiles = vscode.workspace.findFiles as unknown as jest.Mock;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-idx-"));
    for (const n of ["a.md", "bad.md", "c.md"]) {
      fs.writeFileSync(path.join(dir, n), `# ${n}\n`);
    }
    findFiles.mockReset();
    findFiles.mockImplementation(async () =>
      ["a.md", "bad.md", "c.md"].map((n) => vscode.Uri.file(path.join(dir, n))),
    );
    mockParse.mockReset();
    (logWarn as jest.Mock).mockClear();
    (logError as jest.Mock).mockClear();
    _state.progressState.phase = "idle";
    _state.onError = null;
    _state.onProgressPush = null;
  });

  afterEach(() => {
    _state.database = null;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("skips a file whose parse throws and still completes", async () => {
    mockParse.mockImplementation((_c: string, rel: string) => {
      if (rel === "bad.md") throw new Error("boom");
      return { title: rel, links: [], tags: [] };
    });
    const db = makeDb();
    _state.database = db as unknown as GraphDatabase;
    const onIndexChange = jest.fn();
    const sub = onWikilinkIndexChange(onIndexChange);

    try {
      await fullIndex(dir, { force: true });
    } finally {
      sub.dispose();
    }

    expect(onIndexChange).toHaveBeenCalled();
    expect(db.upsertDocument).toHaveBeenCalledTimes(2);
    expect(db.resolveLinks).toHaveBeenCalled();
    expect(_state.progressState.indexDone).toBe(
      _state.progressState.indexTotal,
    );
    expect(_state.progressState.indexTotal).toBe(3);
    expect(_state.progressState.phase).toBe("ready");
    const warned = (logWarn as jest.Mock).mock.calls.map((c) => String(c[1]));
    expect(warned.some((m) => m.includes("bad.md") && m.includes("boom"))).toBe(
      true,
    );
  });

  it("resets phase to idle and includes the file path on outer error", async () => {
    mockParse.mockImplementation((_c: string, rel: string) => ({
      title: rel,
      links: [],
      tags: [],
    }));
    const db = makeDb({
      resolveLinks: jest.fn(() => {
        throw new Error("resolve failed");
      }),
    });
    _state.database = db as unknown as GraphDatabase;
    const onError = jest.fn();
    const onPush = jest.fn();
    _state.onError = onError;
    _state.onProgressPush = onPush;

    await expect(fullIndex(dir, { force: true })).rejects.toThrow(
      "resolve failed",
    );

    expect(_state.progressState.phase).toBe("idle");
    expect(onError).toHaveBeenCalledWith("resolve failed");
    expect(onPush).toHaveBeenCalled();
    const msg = String((logError as jest.Mock).mock.calls[0][1]);
    expect(msg).toContain("c.md");
  });
});
