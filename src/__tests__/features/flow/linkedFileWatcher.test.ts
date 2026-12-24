import * as vscode from "vscode";
import { LinkedFileWatcher } from "../../../features/flow/watcher";

type Handler = (uri: vscode.Uri) => void;

function captureWatcher(): { create: Handler; remove: Handler } {
  const handlers: { create?: Handler; remove?: Handler } = {};
  jest.spyOn(vscode.workspace, "createFileSystemWatcher").mockReturnValue({
    onDidChange: jest.fn(() => ({ dispose: jest.fn() })),
    onDidCreate: jest.fn((h: Handler) => {
      handlers.create = h;
      return { dispose: jest.fn() };
    }),
    onDidDelete: jest.fn((h: Handler) => {
      handlers.remove = h;
      return { dispose: jest.fn() };
    }),
    dispose: jest.fn(),
  } as unknown as vscode.FileSystemWatcher);
  return {
    create: (uri) => handlers.create!(uri),
    remove: (uri) => handlers.remove!(uri),
  };
}

const uri = (fsPath: string) => ({ fsPath }) as vscode.Uri;

describe("LinkedFileWatcher", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("batches creates and deletes, skipping markdown and paths outside the folder", () => {
    const events = captureWatcher();
    const onBatch = jest.fn();
    const watcher = new LinkedFileWatcher("/ws", onBatch, 250);
    watcher.start();

    events.remove(uri("/ws/img/logo.png"));
    events.create(uri("/ws/docs/spec.pdf"));
    events.create(uri("/ws/docs/spec.pdf"));
    events.create(uri("/ws/notes/a.md"));
    events.create(uri("/elsewhere/x.png"));
    expect(onBatch).not.toHaveBeenCalled();

    jest.advanceTimersByTime(250);
    expect(onBatch).toHaveBeenCalledTimes(1);
    expect(onBatch.mock.calls[0][0].sort()).toEqual([
      "docs/spec.pdf",
      "img/logo.png",
    ]);
    watcher.dispose();
  });

  it("drops a pending batch on dispose", () => {
    const events = captureWatcher();
    const onBatch = jest.fn();
    const watcher = new LinkedFileWatcher("/ws", onBatch, 250);
    watcher.start();
    events.remove(uri("/ws/img/logo.png"));
    watcher.dispose();
    jest.advanceTimersByTime(500);
    expect(onBatch).not.toHaveBeenCalled();
  });
});
