import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import { registerAuditHandlers } from "../../../editor/handlers/auditHandler";
import { MessageType } from "../../../shared/messageTypes";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

describe("auditHandler", () => {
  let root: string;
  let docPath: string;

  const dispatch = async (
    type: string,
    message: Record<string, unknown>,
  ): Promise<unknown[]> => {
    const router = makeRouter();
    registerAuditHandlers(router as never);
    const ctx = buildTestContext({
      document: {
        uri: vscode.Uri.file(docPath),
        fileName: docPath,
      } as never,
    });
    await router.dispatch(type, { type, ...message }, ctx);
    return ctx.sent;
  };

  const touch = (relative: string): void => {
    const full = path.join(root, relative);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, "x");
  };

  beforeEach(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "audit-")));
    docPath = path.join(root, "notes", "sub", "doc.md");
    fs.mkdirSync(path.dirname(docPath), { recursive: true });
    jest.replaceProperty(vscode.workspace, "workspaceFolders", [
      { uri: vscode.Uri.file(root), name: "ws", index: 0 },
    ] as never);
    (vscode.window.showOpenDialog as jest.Mock).mockReset();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("registers both audit request types", () => {
    const router = makeRouter();
    registerAuditHandlers(router as never);
    expect(router.handlers.has(MessageType.AUDIT_CHECK_FILE)).toBe(true);
    expect(router.handlers.has(MessageType.AUDIT_PICK_FILE)).toBe(true);
  });

  it("reports an existing file as found, echoing the request id", async () => {
    touch("notes/sub/found.png");

    const sent = await dispatch(MessageType.AUDIT_CHECK_FILE, {
      requestId: "r1",
      path: "found.png",
    });

    expect(sent).toEqual([
      {
        type: MessageType.AUDIT_CHECK_FILE_RESULT,
        requestId: "r1",
        exists: true,
      },
    ]);
  });

  it("reports a missing file as not found", async () => {
    const sent = await dispatch(MessageType.AUDIT_CHECK_FILE, {
      requestId: "r2",
      path: "nope.png",
    });

    expect(sent).toEqual([
      {
        type: MessageType.AUDIT_CHECK_FILE_RESULT,
        requestId: "r2",
        exists: false,
      },
    ]);
  });

  it("resolves ./media/x.png relative to the document's folder", async () => {
    touch("notes/sub/media/tab-panel.png");

    const sent = await dispatch(MessageType.AUDIT_CHECK_FILE, {
      requestId: "r3",
      path: "./media/tab-panel.png",
    });

    expect(sent).toEqual([
      expect.objectContaining({ requestId: "r3", exists: true }),
    ]);
  });

  it("falls back to the workspace root", async () => {
    touch("media/root-only.png");

    const sent = await dispatch(MessageType.AUDIT_CHECK_FILE, {
      requestId: "r4",
      path: "media/root-only.png",
    });

    expect(sent).toEqual([
      expect.objectContaining({ requestId: "r4", exists: true }),
    ]);
  });

  it("decodes %20 and strips #fragments", async () => {
    touch("notes/sub/my file.md");

    const sent = await dispatch(MessageType.AUDIT_CHECK_FILE, {
      requestId: "r5",
      path: "./my%20file.md#section",
    });

    expect(sent).toEqual([
      expect.objectContaining({ requestId: "r5", exists: true }),
    ]);
  });

  it("replies with the chosen file relative to the document", async () => {
    touch("notes/media/pic.png");
    (vscode.window.showOpenDialog as jest.Mock).mockResolvedValue([
      vscode.Uri.file(path.join(root, "notes", "media", "pic.png")),
    ]);

    const sent = await dispatch(MessageType.AUDIT_PICK_FILE, {
      requestId: "p1",
      fileType: "image",
    });

    expect(sent).toEqual([
      {
        type: MessageType.AUDIT_PICK_FILE_RESULT,
        requestId: "p1",
        path: "../media/pic.png",
      },
    ]);
    expect(vscode.window.showOpenDialog).toHaveBeenCalledWith(
      expect.objectContaining({
        canSelectMany: false,
        filters: expect.objectContaining({ Images: expect.any(Array) }),
      }),
    );
  });

  it("prefixes a file below the document folder with ./", async () => {
    (vscode.window.showOpenDialog as jest.Mock).mockResolvedValue([
      vscode.Uri.file(path.join(root, "notes", "sub", "media", "a.png")),
    ]);

    const sent = await dispatch(MessageType.AUDIT_PICK_FILE, {
      requestId: "p2",
      fileType: "any",
    });

    expect(sent).toEqual([expect.objectContaining({ path: "./media/a.png" })]);
  });

  it("replies with a null path when the picker is cancelled", async () => {
    (vscode.window.showOpenDialog as jest.Mock).mockResolvedValue(undefined);

    const sent = await dispatch(MessageType.AUDIT_PICK_FILE, {
      requestId: "p3",
      fileType: "any",
    });

    expect(sent).toEqual([
      { type: MessageType.AUDIT_PICK_FILE_RESULT, requestId: "p3", path: null },
    ]);
  });
});
