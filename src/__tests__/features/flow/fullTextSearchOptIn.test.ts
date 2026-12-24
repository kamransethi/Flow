/** @jest-environment node */
/**
 * Spec 172 B1: full-text search is opt-in and text-only.
 * Setting off → no FTS rows, no search.json (stale one deleted).
 * Setting on → bodies only for .md/.markdown/.csv/.txt, ≤ 1 MB, no NUL.
 * Binary graph files (.xlsx, .pdf, …) are never read; their node hash is size:mtime.
 */

import { describe, it, expect, afterAll, beforeEach } from "@jest/globals";
import * as os from "os";
import * as path from "path";
import * as fs from "fs";

let mockFullText = false;
jest.mock("../../../config/extensionConfig", () => {
  const actual = jest.requireActual<
    typeof import("../../../config/extensionConfig")
  >("../../../config/extensionConfig");
  return {
    ...actual,
    getExtensionConfig: () => ({
      ...actual.getExtensionConfig(),
      indexerFullTextSearch: mockFullText,
    }),
  };
});

import { GraphDatabase } from "../../../core/graph/database";
import { indexDocumentContent } from "../../../core/graph/indexer";
import { indexGraphResourceFileForWikilinks } from "../../../features/flow/flowIndexer";
import {
  isBinaryGraphPath,
  isFullTextPath,
} from "../../../core/graph/graphFileTypes";
import {
  resolveGraphJsonPath,
  resolveSearchJsonPath,
} from "../../../core/graph/storagePaths";
import { readSearchBodies } from "../../../core/graph/load";

const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "flow-fts-optin-"));
afterAll(() => fs.rmSync(TMP_ROOT, { recursive: true, force: true }));

async function openFreshDb(): Promise<{ db: GraphDatabase; ws: string }> {
  const ws = fs.mkdtempSync(path.join(TMP_ROOT, "ws-"));
  const db = new GraphDatabase({
    getConfig: () => ({ fullTextSearch: mockFullText, linkGuardianIgnore: "" }),
  });
  await db.open(ws);
  return { db, ws };
}

function writeSearchJson(ws: string, version: number): void {
  const p = resolveSearchJsonPath(ws);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(
    p,
    JSON.stringify({
      version,
      documents: {
        "a.md": { body: "alpha words", chunks: [] },
        "b.xlsx": { body: "PK\u0003\u0004zipbytes", chunks: [] },
      },
    }),
  );
}

beforeEach(() => {
  mockFullText = false;
});

describe("graphFileTypes", () => {
  it("classifies full-text and binary paths", () => {
    for (const p of ["a.md", "b.markdown", "c.csv", "d.TXT"]) {
      expect(isFullTextPath(p)).toBe(true);
    }
    expect(isFullTextPath("e.xlsx")).toBe(false);
    for (const p of ["a.xlsx", "b.pdf", "c.docx", "d.pptm", "e.mp4"]) {
      expect(isBinaryGraphPath(p)).toBe(true);
    }
    expect(isBinaryGraphPath("a.csv")).toBe(false);
    expect(isBinaryGraphPath("a.md")).toBe(false);
  });
});

describe("full-text search setting off (default)", () => {
  it("stores no body and writes no search.json; deletes a stale one", async () => {
    const { db, ws } = await openFreshDb();
    writeSearchJson(ws, 3);
    indexDocumentContent(db, "a.md", "# A\n\nalpha", "h", true);
    expect(db.getDocumentBody("a.md")).toBeUndefined();
    db.saveNow();
    expect(fs.existsSync(resolveGraphJsonPath(ws))).toBe(true);
    expect(fs.existsSync(resolveSearchJsonPath(ws))).toBe(false);
    db.close();
  });

  it("does not load search.json bodies on open", async () => {
    const ws = fs.mkdtempSync(path.join(TMP_ROOT, "ws-"));
    const seed = new GraphDatabase({
      getConfig: () => ({
        fullTextSearch: mockFullText,
        linkGuardianIgnore: "",
      }),
    });
    await seed.open(ws);
    seed.upsertDocument("a.md", "A", "h");
    seed.saveNow();
    seed.close();
    writeSearchJson(ws, 3);
    const db = new GraphDatabase({
      getConfig: () => ({
        fullTextSearch: mockFullText,
        linkGuardianIgnore: "",
      }),
    });
    await db.open(ws);
    await db.whenSearchReady();
    expect(db.getDocumentBody("a.md")).toBeUndefined();
    db.close();
  });
});

describe("full-text search setting on", () => {
  beforeEach(() => {
    mockFullText = true;
  });

  it("stores text for .md/.csv/.txt only", async () => {
    const { db } = await openFreshDb();
    indexDocumentContent(db, "a.md", "# A\n\nalpha", "h", true);
    indexDocumentContent(db, "b.csv", "x,y\n1,2", "h", true);
    indexDocumentContent(db, "c.txt", "plain words", "h", true);
    indexDocumentContent(db, "d.html", "<p>html</p>", "h", true);
    expect(db.getDocumentBody("a.md")).toContain("alpha");
    expect(db.getDocumentBody("b.csv")).toContain("x,y");
    expect(db.getDocumentBody("c.txt")).toBe("plain words");
    expect(db.getDocumentBody("d.html")).toBeUndefined();
    db.close();
  });

  it("skips bodies over 1 MB and bodies with NUL", async () => {
    const { db } = await openFreshDb();
    indexDocumentContent(db, "big.txt", "a".repeat(1_000_001), "h", true);
    indexDocumentContent(db, "nul.txt", "abc\u0000def", "h", true);
    expect(db.getDocumentBody("big.txt")).toBeUndefined();
    expect(db.getDocumentBody("nul.txt")).toBeUndefined();
    db.close();
  });

  it("writes search.json v4 without indentation", async () => {
    const { db, ws } = await openFreshDb();
    indexDocumentContent(db, "a.md", "# A\n\nalpha", "h", true);
    db.saveNow();
    const raw = fs.readFileSync(resolveSearchJsonPath(ws), "utf-8");
    expect(raw).not.toContain("\n");
    expect(JSON.parse(raw).version).toBe(4);
    db.close();
  });

  it("prunes non-text bodies from a v3 snapshot on load", async () => {
    const ws = fs.mkdtempSync(path.join(TMP_ROOT, "ws-"));
    const seed = new GraphDatabase({
      getConfig: () => ({
        fullTextSearch: mockFullText,
        linkGuardianIgnore: "",
      }),
    });
    await seed.open(ws);
    seed.upsertDocument("a.md", "A", "h");
    seed.upsertDocument("b.xlsx", "b", "h");
    seed.saveNow();
    seed.close();
    writeSearchJson(ws, 3);
    const db = new GraphDatabase({
      getConfig: () => ({
        fullTextSearch: mockFullText,
        linkGuardianIgnore: "",
      }),
    });
    await db.open(ws);
    await db.whenSearchReady();
    expect(db.getDocumentBody("a.md")).toBe("alpha words");
    expect(db.getDocumentBody("b.xlsx")).toBeUndefined();
    db.close();
  });
});

describe("binary graph files", () => {
  it("are never read; node hash is size:mtime", async () => {
    mockFullText = true;
    const { db, ws } = await openFreshDb();
    const file = path.join(ws, "sheet.xlsx");
    fs.writeFileSync(file, Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 1]));
    const spy = jest.spyOn(fs.promises, "readFile");
    await indexGraphResourceFileForWikilinks(db, ws, file);
    expect(spy.mock.calls.some((c) => String(c[0]) === file)).toBe(false);
    spy.mockRestore();
    const st = fs.statSync(file);
    expect(db.getDocumentHash("sheet.xlsx")).toBe(`${st.size}:${st.mtimeMs}`);
    expect(db.getDocumentBody("sheet.xlsx")).toBeUndefined();
    db.close();
  });
});

describe("core/graph/load readSearchBodies", () => {
  it.each([3, 4])("reads a v%i snapshot", (version) => {
    const ws = fs.mkdtempSync(path.join(TMP_ROOT, "ws-"));
    writeSearchJson(ws, version);
    expect(readSearchBodies(resolveSearchJsonPath(ws))["a.md"]).toBe(
      "alpha words",
    );
  });
});
