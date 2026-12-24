/** @jest-environment node */
/**
 * Spec 172 C.1: the background wikilink scan checks git-ignore once per batch
 * (not once per file), never reads a file that has not changed since it was
 * indexed, and yields to the event loop between files.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import type { GraphDatabase } from "../../../core/graph/database";

const mockIndexContent = jest.fn();
jest.mock("../../../core/graph/indexer", () => ({
  parseDocumentFile: jest.fn(() => ({ title: "t", links: [], tags: [] })),
  storeDocumentData: jest.fn(),
  indexDocumentContent: (...a: unknown[]) => mockIndexContent(...a),
}));
const mockCheck = jest.fn();
const mockSingle = jest.fn(async () => false);
jest.mock("../../../features/flow/gitIgnore", () => ({
  isPathGitIgnored: (...a: unknown[]) => mockSingle(...(a as [])),
  checkPathsGitIgnored: (...a: unknown[]) => mockCheck(...a),
  findGitRoot: jest.fn(() => "/repo-root"),
}));
jest.mock("../../../core/logger", () => ({
  logWarn: jest.fn(),
  logError: jest.fn(),
  logInfo: jest.fn(),
}));

import { scheduleBackgroundReindex } from "../../../features/flow/flowIndexer";
import { _state } from "../../../features/flow/flowState";

describe("background wikilink reindex (spec 172 C.1)", () => {
  let dir: string;
  const findFiles = vscode.workspace.findFiles as unknown as jest.Mock;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-bg-"));
    for (const n of ["a.md", "b.md", "ignored.md", "old.md"]) {
      fs.writeFileSync(path.join(dir, n), `# ${n}\n`);
    }
    findFiles.mockReset();
    findFiles.mockImplementation(async (pattern: { pattern?: string }) =>
      String(pattern?.pattern ?? "").endsWith(".md")
        ? ["a.md", "b.md", "ignored.md", "old.md"].map((n) =>
            vscode.Uri.file(path.join(dir, n)),
          )
        : [],
    );
    mockCheck.mockReset();
    mockCheck.mockImplementation(async (_root: string, paths: string[]) => {
      return new Map(paths.map((p) => [p, p.endsWith("ignored.md")]));
    });
    mockSingle.mockClear();
    mockIndexContent.mockReset();
    _state.database = null;
    _state.currentWorkspacePath = null;
  });

  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("one git check per batch, skips ignored and unchanged files", async () => {
    const db = {
      // old.md was indexed after its last write; the others are new.
      getDocumentIndexedAt: jest.fn((rel: string) =>
        rel === "old.md" ? Date.now() + 60_000 : 0,
      ),
      getDocumentHash: jest.fn(() => null),
      upsertDocument: jest.fn(() => 1),
      resolveLinks: jest.fn(),
      saveNow: jest.fn(),
    } as unknown as GraphDatabase;

    scheduleBackgroundReindex(dir, db);
    await new Promise<void>((resolve) => {
      const t = setInterval(() => {
        if ((db.saveNow as jest.Mock).mock.calls.length > 0) {
          clearInterval(t);
          resolve();
        }
      }, 5);
    });

    // One batched check for the markdown scan; no per-file spawns.
    expect(mockCheck).toHaveBeenCalledTimes(1);
    expect(mockSingle).not.toHaveBeenCalled();
    // Only a.md and b.md were read and indexed.
    const indexed = mockIndexContent.mock.calls.map((c) => c[1]).sort();
    expect(indexed).toEqual(["a.md", "b.md"]);
  });
});
