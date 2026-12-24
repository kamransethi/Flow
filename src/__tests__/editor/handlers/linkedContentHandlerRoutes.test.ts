/**
 * Router coverage for linked-content file operations.
 *
 * The xlsx cases are deliberately separate from WRITE_LINKED_FILE: an xlsx
 * is a zip archive and must never be UTF-8 decoded or written as text.
 */

import * as vscode from "vscode";
import { registerLinkedContentHandlers } from "../../../editor/handlers/linkedContentHandler";
import { MessageType } from "../../../shared/messageTypes";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";
import * as xlsxHost from "../../../editor/xlsx/xlsxHost";

function makeExtContext(): vscode.ExtensionContext {
  return {
    globalState: {
      get: jest.fn((_key: string, defaultValue?: unknown) => defaultValue),
      update: jest.fn(async () => undefined),
    },
  } as unknown as vscode.ExtensionContext;
}

const extensionContext = makeExtContext();

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(vscode.workspace, "createFileSystemWatcher").mockReturnValue({
    onDidChange: jest.fn(() => ({ dispose: jest.fn() })),
    onDidDelete: jest.fn(() => ({ dispose: jest.fn() })),
    dispose: jest.fn(),
  } as never);
});

describe("registerLinkedContentHandlers", () => {
  it("registers the text and xlsx file operations", () => {
    const router = makeRouter();
    registerLinkedContentHandlers(router as never, extensionContext);

    expect(router.handlers.has(MessageType.CREATE_LINKED_FILE)).toBe(true);
    expect(router.handlers.has(MessageType.READ_LINKED_FILE)).toBe(true);
    expect(router.handlers.has(MessageType.WRITE_LINKED_FILE)).toBe(true);
    expect(router.handlers.has(MessageType.WRITE_XLSX_LINKED_FILE)).toBe(true);
    expect(router.handlers.has(MessageType.RENAME_LINKED_FILE)).toBe(true);
    expect(router.handlers.has(MessageType.CHECK_FILE_REFERENCES)).toBe(true);
  });
});

describe("linked content text files", () => {
  it("writes a text sidecar and announces its creation", async () => {
    const writeFile = jest
      .spyOn(vscode.workspace.fs, "writeFile")
      .mockResolvedValue(undefined);
    const router = makeRouter();
    const ctx = buildTestContext();
    registerLinkedContentHandlers(router as never, extensionContext);

    await router.dispatch(
      MessageType.CREATE_LINKED_FILE,
      {
        type: MessageType.CREATE_LINKED_FILE,
        filename: "diagram.bpmn",
        content: "<bpmn/>",
        format: "bpmn",
        requestId: "create-abc123",
      },
      ctx,
    );

    expect(writeFile).toHaveBeenCalled();
    // The requestId must come back: it's what lets the asking node adopt the
    // file and every other node ignore it.
    expect(ctx.sent).toContainEqual(
      expect.objectContaining({
        type: MessageType.LINKED_FILE_CREATED,
        filePath: "./diagram.bpmn",
        requestId: "create-abc123",
      }),
    );
  });

  it("reads a text sidecar as UTF-8", async () => {
    jest.spyOn(vscode.workspace.fs, "stat").mockResolvedValue({} as never);
    jest
      .spyOn(vscode.workspace.fs, "readFile")
      .mockResolvedValue(Buffer.from("<bpmn/>"));
    const router = makeRouter();
    const ctx = buildTestContext();
    registerLinkedContentHandlers(router as never, extensionContext);

    await router.dispatch(
      MessageType.READ_LINKED_FILE,
      {
        type: MessageType.READ_LINKED_FILE,
        filePath: "./diagram.bpmn",
        requestId: "r1",
      },
      ctx,
    );

    expect(ctx.sent).toContainEqual(
      expect.objectContaining({
        type: MessageType.LINKED_FILE_READ,
        filePath: "./diagram.bpmn",
        content: "<bpmn/>",
        requestId: "r1",
      }),
    );
  });
});

describe("linked content .xlsx sidecars", () => {
  it("creates an empty workbook instead of writing the text stub", async () => {
    const createXlsx = jest
      .spyOn(xlsxHost, "createEmptyXlsx")
      .mockImplementation(() => {});
    const writeText = jest.spyOn(vscode.workspace.fs, "writeFile");
    const router = makeRouter();
    const ctx = buildTestContext();
    registerLinkedContentHandlers(router as never, extensionContext);

    await router.dispatch(
      MessageType.CREATE_LINKED_FILE,
      {
        type: MessageType.CREATE_LINKED_FILE,
        filename: "budget.xlsx",
        content: "Column A,Column B\n,,",
        format: "spreadsheet",
      },
      ctx,
    );

    expect(createXlsx).toHaveBeenCalledWith(
      expect.stringContaining("budget.xlsx"),
    );
    expect(writeText).not.toHaveBeenCalled();
  });

  it("returns IronCalc bytes instead of decoding an xlsx zip as text", async () => {
    jest.spyOn(vscode.workspace.fs, "stat").mockResolvedValue({} as never);
    const readIc = jest
      .spyOn(xlsxHost, "readXlsxAsIcBase64")
      .mockReturnValue("aW4taXJvbmNhbGM=");
    // Raw bytes may be read to compute the revision hash, but the .xlsx zip
    // must never be *decoded as UTF-8 text* — its content must come from the
    // IronCalc reader, not a Buffer.toString("utf8") of the archive.
    jest
      .spyOn(vscode.workspace.fs, "readFile")
      .mockResolvedValue(Buffer.from([0x50, 0x4b, 0x03, 0x04]) as never);
    const router = makeRouter();
    const ctx = buildTestContext();
    registerLinkedContentHandlers(router as never, extensionContext);

    await router.dispatch(
      MessageType.READ_LINKED_FILE,
      {
        type: MessageType.READ_LINKED_FILE,
        filePath: "./budget.xlsx",
        requestId: "r1",
      },
      ctx,
    );

    expect(readIc).toHaveBeenCalled();
    expect(ctx.sent).toContainEqual(
      expect.objectContaining({
        type: MessageType.LINKED_FILE_READ,
        content: "aW4taXJvbmNhbGM=",
      }),
    );
  });

  it("writes live-grid edits as an .xlsx and acknowledges the save", async () => {
    const writeXlsx = jest
      .spyOn(xlsxHost, "writeIcBase64AsXlsx")
      .mockImplementation(() => {});
    const router = makeRouter();
    const ctx = buildTestContext();
    registerLinkedContentHandlers(router as never, extensionContext);

    await router.dispatch(
      MessageType.WRITE_XLSX_LINKED_FILE,
      {
        type: MessageType.WRITE_XLSX_LINKED_FILE,
        filePath: "./budget.xlsx",
        icBase64: "changed-workbook",
      },
      ctx,
    );

    expect(writeXlsx).toHaveBeenCalledWith(
      expect.stringContaining("budget.xlsx"),
      "changed-workbook",
    );
    expect(ctx.sent).toContainEqual(
      expect.objectContaining({
        type: MessageType.LINKED_FILE_WRITTEN,
        filePath: "./budget.xlsx",
      }),
    );
  });
});

describe("acknowledged, revisioned writes (spec 108 / ADR 0008)", () => {
  it("acknowledges a text write with an ok status and a revision", async () => {
    jest.spyOn(vscode.workspace.fs, "writeFile").mockResolvedValue(undefined);
    jest.spyOn(vscode.workspace.fs, "rename").mockResolvedValue(undefined);
    jest
      .spyOn(vscode.workspace.fs, "readFile")
      .mockResolvedValue(Buffer.from("<bpmn>updated</bpmn>") as never);
    const router = makeRouter();
    const ctx = buildTestContext();
    registerLinkedContentHandlers(router as never, extensionContext);

    await router.dispatch(
      MessageType.WRITE_LINKED_FILE,
      {
        type: MessageType.WRITE_LINKED_FILE,
        filePath: "./diagram.bpmn",
        content: "<bpmn>updated</bpmn>",
        requestId: "w1",
      },
      ctx,
    );

    const result = (ctx.sent as Array<{ type: string }>).find(
      (m) => m.type === MessageType.LINKED_FILE_WRITE_RESULT,
    ) as { status: string; requestId: string; revision?: string } | undefined;
    expect(result).toBeDefined();
    expect(result?.status).toBe("ok");
    expect(result?.requestId).toBe("w1");
    expect(typeof result?.revision).toBe("string");
  });

  it("reports a conflict and skips the write when the revision is stale", async () => {
    jest.spyOn(vscode.workspace.fs, "stat").mockResolvedValue({} as never);
    // Disk currently holds these bytes; their hash won't match "stale-rev".
    jest
      .spyOn(vscode.workspace.fs, "readFile")
      .mockResolvedValue(Buffer.from("on-disk-content") as never);
    const writeFile = jest
      .spyOn(vscode.workspace.fs, "writeFile")
      .mockResolvedValue(undefined);
    const rename = jest
      .spyOn(vscode.workspace.fs, "rename")
      .mockResolvedValue(undefined);
    const router = makeRouter();
    const ctx = buildTestContext();
    registerLinkedContentHandlers(router as never, extensionContext);

    await router.dispatch(
      MessageType.WRITE_LINKED_FILE,
      {
        type: MessageType.WRITE_LINKED_FILE,
        filePath: "./diagram.bpmn",
        content: "my-edit",
        requestId: "w2",
        expectedRevision: "stale-rev",
      },
      ctx,
    );

    expect(writeFile).not.toHaveBeenCalled();
    expect(rename).not.toHaveBeenCalled();
    expect(ctx.sent).toContainEqual(
      expect.objectContaining({
        type: MessageType.LINKED_FILE_WRITE_RESULT,
        status: "conflict",
        requestId: "w2",
      }),
    );
  });

  it("overwrites despite a stale revision when overwrite is set", async () => {
    jest.spyOn(vscode.workspace.fs, "stat").mockResolvedValue({} as never);
    jest
      .spyOn(vscode.workspace.fs, "readFile")
      .mockResolvedValue(Buffer.from("on-disk-content") as never);
    const rename = jest
      .spyOn(vscode.workspace.fs, "rename")
      .mockResolvedValue(undefined);
    jest.spyOn(vscode.workspace.fs, "writeFile").mockResolvedValue(undefined);
    const router = makeRouter();
    const ctx = buildTestContext();
    registerLinkedContentHandlers(router as never, extensionContext);

    await router.dispatch(
      MessageType.WRITE_LINKED_FILE,
      {
        type: MessageType.WRITE_LINKED_FILE,
        filePath: "./diagram.bpmn",
        content: "forced",
        requestId: "w3",
        expectedRevision: "stale-rev",
        overwrite: true,
      },
      ctx,
    );

    expect(rename).toHaveBeenCalled();
    expect(ctx.sent).toContainEqual(
      expect.objectContaining({
        type: MessageType.LINKED_FILE_WRITE_RESULT,
        status: "ok",
        requestId: "w3",
      }),
    );
  });
});

describe("linked content path containment", () => {
  const escapes = ["../secret.txt", "../../etc/passwd", "/etc/passwd"];

  it.each(escapes)("READ refuses %s as not found", async (filePath) => {
    const stat = jest
      .spyOn(vscode.workspace.fs, "stat")
      .mockResolvedValue({} as never);
    const readFile = jest.spyOn(vscode.workspace.fs, "readFile");
    const router = makeRouter();
    const ctx = buildTestContext();
    registerLinkedContentHandlers(router as never, extensionContext);
    await router.dispatch(
      MessageType.READ_LINKED_FILE,
      { type: MessageType.READ_LINKED_FILE, filePath, requestId: "r" },
      ctx,
    );
    expect(stat).not.toHaveBeenCalled();
    expect(readFile).not.toHaveBeenCalled();
    expect(ctx.sent).toContainEqual(
      expect.objectContaining({
        type: MessageType.LINKED_FILE_CHANGED,
        exists: false,
      }),
    );
  });

  it.each(escapes)("WRITE refuses %s with an error", async (filePath) => {
    const writeFile = jest.spyOn(vscode.workspace.fs, "writeFile");
    const router = makeRouter();
    const ctx = buildTestContext();
    registerLinkedContentHandlers(router as never, extensionContext);
    await router.dispatch(
      MessageType.WRITE_LINKED_FILE,
      { type: MessageType.WRITE_LINKED_FILE, filePath, content: "x" },
      ctx,
    );
    expect(writeFile).not.toHaveBeenCalled();
    expect(ctx.sent).toContainEqual(
      expect.objectContaining({
        type: MessageType.LINKED_FILE_WRITE_RESULT,
        status: "error",
      }),
    );
  });

  it.each(escapes)("CREATE refuses %s without writing", async (filename) => {
    const writeFile = jest.spyOn(vscode.workspace.fs, "writeFile");
    const router = makeRouter();
    const ctx = buildTestContext();
    registerLinkedContentHandlers(router as never, extensionContext);
    await router.dispatch(
      MessageType.CREATE_LINKED_FILE,
      {
        type: MessageType.CREATE_LINKED_FILE,
        filename,
        content: "x",
        format: "txt",
        requestId: "c",
      },
      ctx,
    );
    expect(writeFile).not.toHaveBeenCalled();
    expect(ctx.sent).not.toContainEqual(
      expect.objectContaining({ type: MessageType.LINKED_FILE_CREATED }),
    );
  });
});
