/** @jest-environment node */
/** Spec 231 Flow Sheets host controller: snapshot, writeback, undo, export. */
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { GraphDatabase } from "../../../core/graph/database";
import { indexDocumentContent } from "../../../core/graph/indexer";
import {
  createSheetPanelController,
  type SheetPanelDeps,
} from "../../../editor/handlers/sheetHandler";
import { MessageType } from "../../../shared/messageTypes";
import type {
  SheetApplyResult,
  SheetExportResult,
  SheetSnapshot,
  SheetUndoResult,
} from "../../../shared/payloads/sheetPayloads";

const roots: string[] = [];
const dbs: GraphDatabase[] = [];

afterEach(() => {
  for (const db of dbs.splice(0)) db.close();
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

const A_CONTENT =
  '---\ntitle: A\nstatus: In progress\npriority: 3\nowner: "[[Alice]]"\n---\n\n# A\n';
const B_CONTENT =
  '---\ntitle: B\nstatus: Not started\npriority: 2\nowner: "[[Bob]]"\n---\n\n# B\n';
const C_CONTENT =
  '---\ntitle: C\nstatus: Blocked\npriority: 4\nowner: "[[Carol]]"\n---\n\n# C\n';

async function setup(identity = "Alice") {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "flow-sheet-host-"));
  roots.push(ws);
  fs.mkdirSync(path.join(ws, "notes"), { recursive: true });
  fs.writeFileSync(path.join(ws, "notes", "a.md"), A_CONTENT, "utf8");
  fs.writeFileSync(path.join(ws, "notes", "b.md"), B_CONTENT, "utf8");
  fs.writeFileSync(path.join(ws, "notes", "c.md"), C_CONTENT, "utf8");
  const db = new GraphDatabase({ storageRoot: path.join(ws, "store") });
  await db.open(ws);
  dbs.push(db);
  indexDocumentContent(db, "notes/a.md", A_CONTENT, "a1", true);
  indexDocumentContent(db, "notes/b.md", B_CONTENT, "b1", true);
  indexDocumentContent(db, "notes/c.md", C_CONTENT, "c1", true);
  const sent: Array<{ type?: string; [key: string]: unknown }> = [];
  const refreshed: string[][] = [];
  const openNote = jest.fn((_path: string) => undefined);
  const saveExport = jest.fn(async (): Promise<SheetExportResult> => ({
    saved: true,
    path: "/tmp/export.csv",
  }));
  const deps: SheetPanelDeps = {
    webview: {
      postMessage: async (message: unknown) => {
        sent.push(message as { type?: string });
        return true;
      },
    },
    workspacePath: ws,
    getDb: () => db,
    getIdentity: () => identity,
    openNote,
    refreshNotes: async (rels) => {
      refreshed.push(rels);
      for (const rel of rels) {
        const content = fs.readFileSync(path.join(ws, rel), "utf8");
        indexDocumentContent(db, rel, content, `r-${Date.now()}`, true);
      }
    },
    saveExport,
  };
  const controller = createSheetPanelController(deps);
  return { ws, db, controller, sent, refreshed, openNote, saveExport };
}

function messagesOf<T>(sent: Array<{ type?: string }>, type: string): T[] {
  return sent.filter((m) => m.type === type) as unknown as T[];
}

describe("spec 231 sheet host controller", () => {
  it("AC-008 builds a typed snapshot with identity and read-only derived columns", async () => {
    const ctx = await setup("Alice");
    await ctx.controller.handleMessage({ type: MessageType.SHEET_READY });
    const snapshots = messagesOf<SheetSnapshot>(
      ctx.sent,
      MessageType.SHEET_SNAPSHOT,
    );
    expect(snapshots).toHaveLength(1);
    const snap = snapshots[0];
    expect(snap.me).toBe("alice");
    expect(snap.columns.map((c) => c.key)).toEqual(
      expect.arrayContaining([
        "title",
        "status",
        "priority",
        "due",
        "owner",
        "links",
      ]),
    );
    expect(snap.columns.find((c) => c.key === "links")).toMatchObject({
      derived: true,
      editable: false,
    });
    expect(snap.columns.find((c) => c.key === "title")).toMatchObject({
      derived: true,
      editable: false,
    });
    const a = snap.rows.find((r) => r.path === "notes/a.md");
    expect(a?.values).toMatchObject({ status: "In progress", priority: 3 });
    expect(typeof a?.mtimeMs).toBe("number");
    expect(a?.mtimeMs).toBeGreaterThan(0);
    expect(snap.rows.find((r) => r.path === "notes/c.md")?.values.status).toBe(
      "Blocked",
    );
  });

  it("snapshot identity defaults to null when unresolved and reports a missing index", async () => {
    const ctx = await setup("");
    await ctx.controller.handleMessage({ type: MessageType.SHEET_READY });
    const snap = messagesOf<SheetSnapshot>(
      ctx.sent,
      MessageType.SHEET_SNAPSHOT,
    )[0];
    expect(snap.me).toBeNull();
    const sent: Array<{ type?: string; error?: string }> = [];
    const emptyCtl = createSheetPanelController({
      webview: {
        postMessage: async (m: unknown) => {
          sent.push(m as { type?: string; error?: string });
          return true;
        },
      },
      workspacePath: "/tmp/none",
      getDb: () => null,
      getIdentity: () => "Alice",
    });
    await emptyCtl.handleMessage({ type: MessageType.SHEET_READY });
    expect(sent[0]?.type).toBe(MessageType.SHEET_SNAPSHOT);
    expect(String(sent[0]?.error)).toMatch(/index/i);
  });

  it("AC-011 rejects derived/read-only column edits without touching bytes", async () => {
    const ctx = await setup();
    const before = fs.readFileSync(path.join(ctx.ws, "notes/a.md"), "utf8");
    const mtime = fs.statSync(path.join(ctx.ws, "notes/a.md")).mtimeMs;
    await ctx.controller.handleMessage({
      type: MessageType.SHEET_APPLY,
      changes: [
        {
          notePath: "notes/a.md",
          key: "links",
          value: 5,
          expectedMtime: mtime,
        },
        {
          notePath: "notes/a.md",
          key: "title",
          value: "Renamed",
          expectedMtime: mtime,
        },
      ],
    });
    const result = messagesOf<SheetApplyResult>(
      ctx.sent,
      MessageType.SHEET_APPLY_RESULT,
    )[0];
    expect(result.results).toHaveLength(2);
    expect(
      result.results.every(
        (r) => r.invalid && /read-only/i.test(r.reason ?? ""),
      ),
    ).toBe(true);
    expect(result.canUndo).toBe(false);
    expect(fs.readFileSync(path.join(ctx.ws, "notes/a.md"), "utf8")).toBe(
      before,
    );
    expect(ctx.refreshed).toEqual([]);
  });

  it("AC-014/AC-016 bulk summary reports valid, invalid, conflict and error outcomes; undo restores exact bytes", async () => {
    const ctx = await setup();
    const aPath = path.join(ctx.ws, "notes/a.md");
    const bPath = path.join(ctx.ws, "notes/b.md");
    const cPath = path.join(ctx.ws, "notes/c.md");
    const origA = fs.readFileSync(aPath, "utf8");
    const origB = fs.readFileSync(bPath, "utf8");
    const beforeMtimeA = fs.statSync(aPath).mtimeMs;
    const beforeMtimeB = fs.statSync(bPath).mtimeMs;
    const staleMtimeC = fs.statSync(cPath).mtimeMs;
    const externalC = `${C_CONTENT}\nExternal edit keeps this line.\n`;
    fs.writeFileSync(cPath, externalC, "utf8");
    const bumped = new Date(Date.now() + 2000);
    fs.utimesSync(cPath, bumped, bumped);

    await ctx.controller.handleMessage({
      type: MessageType.SHEET_APPLY,
      changes: [
        {
          notePath: "notes/a.md",
          key: "status",
          value: "Done",
          expectedMtime: beforeMtimeA,
        },
        {
          notePath: "notes/b.md",
          key: "priority",
          value: "abc",
          expectedMtime: beforeMtimeB,
        },
        {
          notePath: "notes/c.md",
          key: "priority",
          value: 5,
          expectedMtime: staleMtimeC,
        },
        {
          notePath: "notes/missing.md",
          key: "owner",
          value: "[[X]]",
          expectedMtime: 1,
        },
      ],
    });

    const apply = messagesOf<SheetApplyResult>(
      ctx.sent,
      MessageType.SHEET_APPLY_RESULT,
    )[0];
    expect(apply.summary).toMatchObject({
      notesChanged: 1,
      cellsUpdated: 1,
      invalidValuesReverted: 1,
      conflictsStopped: 1,
      errors: 1,
    });
    expect(apply.summary.message).toContain("1 note changed");
    expect(apply.summary.message).toContain("1 cell updated");
    expect(apply.summary.message).toContain("1 invalid value reverted");
    expect(apply.summary.message).toContain("1 conflict stopped");
    expect(apply.summary.message).toContain("1 error");
    expect(apply.canUndo).toBe(true);
    expect(apply.results[0]).toMatchObject({ ok: true });
    expect(apply.results[1]).toMatchObject({ ok: false, invalid: true });
    expect(apply.results[1].reason).toMatch(/number/i);
    expect(apply.results[2]).toMatchObject({ ok: false, conflict: true });
    expect(apply.results[3]).toMatchObject({ ok: false });
    expect(apply.results[3].error).toBeTruthy();

    expect(fs.readFileSync(aPath, "utf8")).toContain("status: Done");
    expect(fs.readFileSync(aPath, "utf8")).toContain("priority: 3");
    expect(fs.readFileSync(bPath, "utf8")).toBe(origB);
    expect(fs.readFileSync(cPath, "utf8")).toBe(externalC);
    expect(ctx.refreshed).toEqual([["notes/a.md"]]);
    const snapshots = messagesOf<SheetSnapshot>(
      ctx.sent,
      MessageType.SHEET_SNAPSHOT,
    );
    const after = snapshots[snapshots.length - 1];
    expect(after.rows.find((r) => r.path === "notes/a.md")?.values.status).toBe(
      "Done",
    );
    expect(
      after.rows.find((r) => r.path === "notes/b.md")?.values.priority,
    ).toBe(2);
    expect(
      after.rows.find((r) => r.path === "notes/c.md")?.values.priority,
    ).toBe(4);

    await ctx.controller.handleMessage({ type: MessageType.SHEET_UNDO });
    const undo = messagesOf<SheetUndoResult>(
      ctx.sent,
      MessageType.SHEET_UNDO_RESULT,
    )[0];
    expect(undo).toMatchObject({ ok: true, canUndo: false });
    expect(fs.readFileSync(aPath, "utf8")).toBe(origA);
    const snapshots2 = messagesOf<SheetSnapshot>(
      ctx.sent,
      MessageType.SHEET_SNAPSHOT,
    );
    expect(
      snapshots2[snapshots2.length - 1].rows.find(
        (r) => r.path === "notes/a.md",
      )?.values.status,
    ).toBe("In progress");
  });

  it("AC-014 refuses a change with no expected mtime instead of writing unguarded", async () => {
    const ctx = await setup();
    const aPath = path.join(ctx.ws, "notes/a.md");
    const before = fs.readFileSync(aPath, "utf8");
    await ctx.controller.handleMessage({
      type: MessageType.SHEET_APPLY,
      changes: [{ notePath: "notes/a.md", key: "status", value: "Done" }],
    });
    const apply = messagesOf<SheetApplyResult>(
      ctx.sent,
      MessageType.SHEET_APPLY_RESULT,
    )[0];
    expect(apply.results[0]).toMatchObject({ ok: false, conflict: true });
    expect(apply.summary.conflictsStopped).toBe(1);
    expect(fs.readFileSync(aPath, "utf8")).toBe(before);
  });

  it("AC-015 undo stops when the file changed after the write", async () => {
    const ctx = await setup();
    const aPath = path.join(ctx.ws, "notes/a.md");
    await ctx.controller.handleMessage({
      type: MessageType.SHEET_APPLY,
      changes: [
        {
          notePath: "notes/a.md",
          key: "priority",
          value: 7,
          expectedMtime: fs.statSync(aPath).mtimeMs,
        },
      ],
    });
    const afterWrite = fs.readFileSync(aPath, "utf8");
    const external = `${afterWrite}\nExternal after write.\n`;
    fs.writeFileSync(aPath, external, "utf8");
    const bumped = new Date(Date.now() + 2000);
    fs.utimesSync(aPath, bumped, bumped);
    await ctx.controller.handleMessage({ type: MessageType.SHEET_UNDO });
    const undo = messagesOf<SheetUndoResult>(
      ctx.sent,
      MessageType.SHEET_UNDO_RESULT,
    )[0];
    expect(undo).toMatchObject({ ok: false, conflict: true, canUndo: true });
    expect(fs.readFileSync(aPath, "utf8")).toBe(external);
  });

  it("AC-011/FR-016 exports a labelled snapshot through the save seam without touching notes", async () => {
    const ctx = await setup();
    const beforeA = fs.readFileSync(path.join(ctx.ws, "notes/a.md"), "utf8");
    await ctx.controller.handleMessage({
      type: MessageType.SHEET_EXPORT_SNAPSHOT,
      csv: "# Flow sheet snapshot - not the source of truth. Edit the notes to change data.\r\nTitle\r\n",
      filename: "my snapshot?.csv",
    });
    expect(ctx.saveExport).toHaveBeenCalledTimes(1);
    const payload = (ctx.saveExport.mock.calls[0] as unknown[])[0] as {
      csv: string;
      filename: string;
    };
    expect(payload.filename).toBe("my-snapshot-.csv");
    expect(payload.csv.split(/\r?\n/)[0]).toMatch(/not the source of truth/i);
    const result = messagesOf<SheetExportResult>(
      ctx.sent,
      MessageType.SHEET_EXPORT_RESULT,
    )[0];
    expect(result).toMatchObject({ saved: true, path: "/tmp/export.csv" });
    expect(fs.readFileSync(path.join(ctx.ws, "notes/a.md"), "utf8")).toBe(
      beforeA,
    );
    expect(ctx.refreshed).toEqual([]);
  });

  it("opens a note by its snapshot path and ignores malformed payloads", async () => {
    const ctx = await setup();
    await ctx.controller.handleMessage({
      type: MessageType.SHEET_OPEN_NOTE,
      path: "notes/a.md",
    });
    expect(ctx.openNote).toHaveBeenCalledWith("notes/a.md");
    await ctx.controller.handleMessage({
      type: MessageType.SHEET_OPEN_NOTE,
      path: 12,
    });
    expect(ctx.openNote).toHaveBeenCalledTimes(1);
    await ctx.controller.handleMessage({
      type: MessageType.SHEET_APPLY,
      changes: "not-an-array",
    });
    const apply = messagesOf<SheetApplyResult>(
      ctx.sent,
      MessageType.SHEET_APPLY_RESULT,
    )[0];
    expect(apply.summary.cellsUpdated).toBe(0);
    expect(apply.canUndo).toBe(false);
  });
});
