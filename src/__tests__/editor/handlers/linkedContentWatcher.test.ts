/**
 * Linked-file watcher: a delete that is followed by a recreate (how many
 * writers replace a file on save) must not flash "Linked file not found" or
 * lose the watcher; a delete that stands is reported once the grace passes.
 */

import * as vscode from "vscode";
import { registerLinkedContentHandlers } from "../../../editor/handlers/linkedContentHandler";
import { MessageType } from "../../../shared/messageTypes";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

const extensionContext = {
  globalState: {
    get: jest.fn((_key: string, defaultValue?: unknown) => defaultValue),
    update: jest.fn(async () => undefined),
  },
} as unknown as vscode.ExtensionContext;

interface Watcher {
  fireDelete: () => void;
  fireCreate: () => void;
  dispose: jest.Mock;
}

function mockWatcher(): Watcher {
  let onDelete: () => void = () => {};
  let onCreate: () => void = () => {};
  const dispose = jest.fn();
  jest.spyOn(vscode.workspace, "createFileSystemWatcher").mockReturnValue({
    onDidChange: jest.fn(() => ({ dispose: jest.fn() })),
    onDidCreate: jest.fn((cb: () => void) => {
      onCreate = cb;
      return { dispose: jest.fn() };
    }),
    onDidDelete: jest.fn((cb: () => void) => {
      onDelete = cb;
      return { dispose: jest.fn() };
    }),
    dispose,
  } as never);
  return {
    fireDelete: () => onDelete(),
    fireCreate: () => onCreate(),
    dispose,
  };
}

async function subscribe(filePath: string) {
  const router = makeRouter();
  const ctx = buildTestContext();
  registerLinkedContentHandlers(router as never, extensionContext);
  await router.dispatch(
    MessageType.READ_LINKED_FILE,
    { type: MessageType.READ_LINKED_FILE, filePath, requestId: "r1" },
    ctx,
  );
  ctx.sent.length = 0;
  return ctx;
}

const missing = (sent: unknown[]) =>
  sent.filter((m) => (m as { exists?: boolean }).exists === false);

describe("linked file watcher delete handling", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(vscode.workspace.fs, "stat").mockResolvedValue({} as never);
    jest
      .spyOn(vscode.workspace.fs, "readFile")
      .mockResolvedValue(Buffer.from("{}"));
    jest.useFakeTimers();
  });
  afterEach(() => jest.useRealTimers());

  it("does not report missing when the file is recreated within the grace", async () => {
    const w = mockWatcher();
    const ctx = await subscribe("./recreated.excalidraw");

    w.fireDelete();
    await jest.advanceTimersByTimeAsync(100);
    expect(missing(ctx.sent)).toHaveLength(0);

    // Writer finished: the file is back by the time the grace expires.
    await jest.advanceTimersByTimeAsync(400);
    expect(missing(ctx.sent)).toHaveLength(0);
    expect(ctx.sent).toContainEqual(
      expect.objectContaining({
        type: MessageType.LINKED_FILE_CHANGED,
        filePath: "./recreated.excalidraw",
        exists: true,
      }),
    );
    expect(w.dispose).not.toHaveBeenCalled();
  });

  it("reports missing once the grace passes and the file is still gone", async () => {
    const w = mockWatcher();
    const ctx = await subscribe("./gone.excalidraw");
    jest
      .spyOn(vscode.workspace.fs, "stat")
      .mockRejectedValue(new Error("FileNotFound"));

    w.fireDelete();
    await jest.advanceTimersByTimeAsync(100);
    expect(missing(ctx.sent)).toHaveLength(0);

    await jest.advanceTimersByTimeAsync(400);
    expect(missing(ctx.sent)).toHaveLength(1);
  });

  it("keeps watching after a delete so a later create re-renders", async () => {
    const w = mockWatcher();
    const ctx = await subscribe("./late.excalidraw");
    const stat = jest
      .spyOn(vscode.workspace.fs, "stat")
      .mockRejectedValue(new Error("FileNotFound"));

    w.fireDelete();
    await jest.advanceTimersByTimeAsync(500);
    expect(missing(ctx.sent)).toHaveLength(1);
    expect(w.dispose).not.toHaveBeenCalled();

    stat.mockResolvedValue({} as never);
    w.fireCreate();
    await jest.advanceTimersByTimeAsync(0);
    expect(ctx.sent).toContainEqual(
      expect.objectContaining({ exists: true, filePath: "./late.excalidraw" }),
    );
  });
});
