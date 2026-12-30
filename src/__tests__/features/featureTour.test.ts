/** @jest-environment node */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import JSZip from "jszip";
import * as vscode from "vscode";
import {
  FEATURE_TOUR_ARCHIVE_URL,
  FEATURE_TOUR_ARCHIVE_URLS,
  FEATURE_TOUR_OPEN_MARKER,
  FEATURE_TOUR_README,
  FEATURE_TOUR_REPO_URL,
  OPEN_FEATURE_TOUR_COMMAND,
  type FeatureTourFetch,
  type FeatureTourTransport,
  consumeFeatureTourOpenMarker,
  downloadFeatureTourArchive,
  extractFeatureTourArchive,
  featureTourCacheDir,
  hasCachedFeatureTour,
  openFeatureTour,
  registerFeatureTourOpenMarker,
  replaceFeatureTourCache,
  resolveFeatureTourEntry,
  RETRY_ACTION,
  OPEN_REPOSITORY_ACTION,
} from "../../features/featureTour";

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "flow-tour-command-"));
}

function makeContext(root: string) {
  const storageRoot = path.join(root, "storage");
  const context = {
    extensionUri: { fsPath: path.join(root, "extension") },
    globalStorageUri: { fsPath: storageRoot },
    extension: { packageJSON: { version: "1.2.3" } },
    subscriptions: [],
  } as unknown as vscode.ExtensionContext;
  return { context, storageRoot };
}

async function makeZip(
  files: Record<string, string>,
  prefix = "flow-feature-tour-main/",
): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(files)) {
    zip.file(`${prefix}${name}`, content);
  }
  return zip.generateAsync({ type: "uint8array" });
}

describe("feature tour download and cache", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("downloads the public repository's main archive", async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    });
    const bytes = await downloadFeatureTourArchive(fetchImpl);
    expect(fetchImpl).toHaveBeenCalledWith(
      FEATURE_TOUR_ARCHIVE_URL,
      expect.any(AbortSignal),
    );
    expect(FEATURE_TOUR_ARCHIVE_URL).toBe(
      "https://github.com/kamransethi/flow-feature-tour/archive/refs/heads/main.zip",
    );
    expect(Array.from(FEATURE_TOUR_ARCHIVE_URLS)).toEqual([
      "https://github.com/kamransethi/flow-feature-tour/archive/refs/heads/main.zip",
      "https://codeload.github.com/kamransethi/flow-feature-tour/zip/refs/heads/main",
    ]);
    expect(Array.from(bytes)).toEqual([1, 2, 3]);
  });

  it("reports a non-OK GitHub response", async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: false,
      status: 404,
      statusText: "Not Found",
      arrayBuffer: async () => new ArrayBuffer(0),
    });
    await expect(downloadFeatureTourArchive(fetchImpl)).rejects.toThrow(
      /404 Not Found/,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("falls back to the codeload archive URL when the first host fails", async () => {
    const fetchImpl = jest
      .fn()
      .mockRejectedValueOnce(new Error("connect ETIMEDOUT"))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        arrayBuffer: async () => new Uint8Array([4, 5, 6]).buffer,
      });
    const logs: string[] = [];
    const bytes = await downloadFeatureTourArchive(fetchImpl, {
      log: (line) => logs.push(line),
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[0][0]).toBe(FEATURE_TOUR_ARCHIVE_URLS[0]);
    expect(fetchImpl.mock.calls[1][0]).toBe(FEATURE_TOUR_ARCHIVE_URLS[1]);
    expect(Array.from(bytes)).toEqual([4, 5, 6]);
    expect(logs.join("\n")).toContain("✗ github.com:");
  });

  it("times out when the request never settles, even if fetch ignores the abort signal", async () => {
    const signals: AbortSignal[] = [];
    const fetchImpl = jest.fn((_url: string, signal: AbortSignal) => {
      signals.push(signal);
      return new Promise<never>(() => undefined);
    }) as unknown as FeatureTourFetch;
    const started = Date.now();
    await expect(
      downloadFeatureTourArchive(fetchImpl, { timeoutMs: 40 }),
    ).rejects.toThrow(/timed out/i);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(signals).toHaveLength(2);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
  });

  it("times out when the response body never finishes", async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      arrayBuffer: () => new Promise<ArrayBuffer>(() => undefined),
    });
    await expect(
      downloadFeatureTourArchive(fetchImpl, { timeoutMs: 40 }),
    ).rejects.toThrow(/timed out/i);
  });

  it("uses VS Code's unpatched Node fetch first when it is available", async () => {
    type Scope = typeof globalThis & { __vscodeOriginalFetch?: unknown };
    const scope = globalThis as Scope;
    const original = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      arrayBuffer: async () => new Uint8Array([7, 8]).buffer,
    });
    const patched = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      arrayBuffer: async () => new Uint8Array([9]).buffer,
    });
    scope.__vscodeOriginalFetch = original;
    const fetchSpy = jest
      .spyOn(globalThis, "fetch")
      .mockImplementation(patched as unknown as typeof fetch);
    try {
      const logs: string[] = [];
      const bytes = await downloadFeatureTourArchive(undefined, {
        log: (line) => logs.push(line),
      });
      expect(original).toHaveBeenCalledWith(FEATURE_TOUR_ARCHIVE_URL, {
        signal: expect.any(AbortSignal),
      });
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(Array.from(bytes)).toEqual([7, 8]);
      expect(logs.join("\n")).toContain("(Node fetch)");
    } finally {
      delete scope.__vscodeOriginalFetch;
    }
  });

  it("falls through to VS Code's fetch when the Node fetch stalls past its share", async () => {
    type Scope = typeof globalThis & { __vscodeOriginalFetch?: unknown };
    const scope = globalThis as Scope;
    scope.__vscodeOriginalFetch = jest.fn(
      () => new Promise<never>(() => undefined),
    );
    const patched = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer,
    });
    const fetchSpy = jest
      .spyOn(globalThis, "fetch")
      .mockImplementation(patched as unknown as typeof fetch);
    try {
      const logs: string[] = [];
      const bytes = await downloadFeatureTourArchive(undefined, {
        timeoutMs: 120,
        log: (line) => logs.push(line),
      });
      expect(Array.from(bytes)).toEqual([1, 2, 3, 4]);
      expect(fetchSpy).toHaveBeenCalled();
      expect(logs.join("\n")).toContain("✗ github.com: Node fetch: Timed out");
      expect(logs.join("\n")).toContain("(VS Code fetch)");
    } finally {
      delete scope.__vscodeOriginalFetch;
    }
  });

  it("tries each transport's hosts and fails with the last error", async () => {
    const calls: string[] = [];
    const transports: FeatureTourTransport[] = [
      {
        label: "first",
        download: async (url) => {
          calls.push(`A:${url}`);
          throw new Error("nope");
        },
      },
      {
        label: "second",
        download: async (url) => {
          calls.push(`B:${url}`);
          throw new Error("still nope");
        },
      },
    ];
    const logs: string[] = [];
    await expect(
      downloadFeatureTourArchive(undefined, {
        transports,
        log: (line) => logs.push(line),
      }),
    ).rejects.toThrow("still nope");
    expect(calls).toEqual([
      `A:${FEATURE_TOUR_ARCHIVE_URLS[0]}`,
      `A:${FEATURE_TOUR_ARCHIVE_URLS[1]}`,
      `B:${FEATURE_TOUR_ARCHIVE_URLS[0]}`,
      `B:${FEATURE_TOUR_ARCHIVE_URLS[1]}`,
    ]);
    const text = logs.join("\n");
    expect(text).toContain("✗ github.com: first: nope");
    expect(text).toContain("✗ codeload.github.com: second: still nope");
  });

  it("extracts the archive with its top-level folder stripped", async () => {
    const root = tempRoot();
    const target = path.join(root, "tour");
    const archive = await makeZip({
      "README.md": "# Tour\n",
      "01_writing/01_welcome.md": "# Welcome\n",
    });
    await extractFeatureTourArchive(archive, target);
    expect(fs.readFileSync(path.join(target, "README.md"), "utf8")).toBe(
      "# Tour\n",
    );
    expect(
      fs.readFileSync(path.join(target, "01_writing", "01_welcome.md"), "utf8"),
    ).toBe("# Welcome\n");
  });

  it("rejects archive entries that escape the target folder", () => {
    const root = tempRoot();
    const target = path.join(root, "tour");
    for (const name of [
      "tour/../../escape.txt",
      "/etc/passwd",
      "tour\\evil.md",
      "tour/",
    ]) {
      expect(() => resolveFeatureTourEntry(name, true, target)).toThrow(
        /Unsafe path/,
      );
    }
    expect(resolveFeatureTourEntry("tour/a.md", true, target)).toBe(
      path.join(target, "a.md"),
    );
    expect(resolveFeatureTourEntry("a/b.md", false, target)).toBe(
      path.join(target, "a", "b.md"),
    );
  });

  it("replaces the previous cache and removes stale files", async () => {
    const root = tempRoot();
    const dest = path.join(root, "feature-tour");
    fs.mkdirSync(dest, { recursive: true });
    fs.writeFileSync(path.join(dest, "README.md"), "# Edited notes\n");
    fs.writeFileSync(path.join(dest, "stale.md"), "old\n");
    await replaceFeatureTourCache(
      await makeZip({ "README.md": "# Fresh tour\n" }),
      dest,
    );
    expect(fs.readFileSync(path.join(dest, "README.md"), "utf8")).toBe(
      "# Fresh tour\n",
    );
    expect(fs.existsSync(path.join(dest, "stale.md"))).toBe(false);
    expect(hasCachedFeatureTour(dest)).toBe(true);
  });

  it("keeps the previous cache when a new archive is invalid", async () => {
    const root = tempRoot();
    const dest = path.join(root, "feature-tour");
    fs.mkdirSync(dest, { recursive: true });
    fs.writeFileSync(path.join(dest, "README.md"), "# Last good\n");
    const emptyZip = await new JSZip().generateAsync({ type: "uint8array" });
    await expect(replaceFeatureTourCache(emptyZip, dest)).rejects.toThrow(
      /archive is empty/,
    );
    expect(fs.readFileSync(path.join(dest, "README.md"), "utf8")).toBe(
      "# Last good\n",
    );
  });
});

describe("feature tour command", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    (vscode.workspace as { workspaceFolders: unknown }).workspaceFolders =
      undefined;
  });

  it("writes the pending-open marker before opening the fresh cache", async () => {
    const root = tempRoot();
    const { context } = makeContext(root);
    const cacheDir = featureTourCacheDir(context);
    const marker = path.join(cacheDir, FEATURE_TOUR_OPEN_MARKER);
    let markerAtOpen = false;
    const openFolder = jest.fn(async () => {
      markerAtOpen = fs.existsSync(marker);
    });
    await openFeatureTour(context, {
      fetchArchive: async () => makeZip({ [FEATURE_TOUR_README]: "# Tour\n" }),
      openFolder,
    });
    expect(openFolder).toHaveBeenCalledWith(cacheDir);
    expect(markerAtOpen).toBe(true);
    expect(JSON.parse(fs.readFileSync(marker, "utf8"))).toMatchObject({
      file: FEATURE_TOUR_README,
    });
  });

  it("downloads fresh, replaces the cache and opens it in a new window", async () => {
    const root = tempRoot();
    const { context } = makeContext(root);
    const cacheDir = featureTourCacheDir(context);
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(path.join(cacheDir, "README.md"), "# My notes\n");
    const execute = jest
      .spyOn(vscode.commands, "executeCommand")
      .mockResolvedValue(undefined as never);
    const openFolder = jest.fn().mockResolvedValue(undefined);
    const fetchArchive = jest
      .fn()
      .mockResolvedValue(await makeZip({ "README.md": "# Fresh tour\n" }));
    await openFeatureTour(context, { fetchArchive, openFolder });
    expect(fetchArchive).toHaveBeenCalledTimes(1);
    expect(fs.readFileSync(path.join(cacheDir, "README.md"), "utf8")).toBe(
      "# Fresh tour\n",
    );
    expect(openFolder).toHaveBeenCalledWith(cacheDir);
    expect(execute).not.toHaveBeenCalled();
  });

  it("opens the default folder command with forceNewWindow", async () => {
    const root = tempRoot();
    const { context } = makeContext(root);
    const execute = jest
      .spyOn(vscode.commands, "executeCommand")
      .mockResolvedValue(undefined as never);
    await openFeatureTour(context, {
      fetchArchive: async () => makeZip({ "README.md": "# Tour\n" }),
    });
    expect(execute).toHaveBeenCalledWith(
      "vscode.openFolder",
      expect.objectContaining({ fsPath: featureTourCacheDir(context) }),
      { forceNewWindow: true },
    );
  });

  it("opens the last successful download when the network fails", async () => {
    const root = tempRoot();
    const { context } = makeContext(root);
    const cacheDir = featureTourCacheDir(context);
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(path.join(cacheDir, "README.md"), "# Last good\n");
    const marker = path.join(cacheDir, FEATURE_TOUR_OPEN_MARKER);
    let markerAtOpen = false;
    const openFolder = jest.fn(async () => {
      markerAtOpen = fs.existsSync(marker);
    });
    const fail = jest.fn();
    await openFeatureTour(context, {
      fetchArchive: async () => {
        throw new Error("offline");
      },
      openFolder,
      fail,
    });
    expect(openFolder).toHaveBeenCalledWith(cacheDir);
    expect(markerAtOpen).toBe(true);
    expect(fail).not.toHaveBeenCalled();
  });

  it("reports a stalled download instead of hanging forever", async () => {
    const root = tempRoot();
    const { context } = makeContext(root);
    const openFolder = jest.fn().mockResolvedValue(undefined);
    const fail = jest.fn().mockResolvedValue(undefined);
    const fetchImpl = jest.fn(
      () => new Promise<never>(() => undefined),
    ) as unknown as FeatureTourFetch;
    await openFeatureTour(context, {
      fetch: fetchImpl,
      downloadTimeoutMs: 40,
      openFolder,
      fail,
    });
    expect(openFolder).not.toHaveBeenCalled();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fail).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringMatching(/timed out/i) }),
    );
  });

  it("offers Retry and the repository link when no download exists", async () => {
    const root = tempRoot();
    const { context } = makeContext(root);
    const openFolder = jest.fn().mockResolvedValue(undefined);
    const fail = jest.fn().mockResolvedValue(undefined);
    await openFeatureTour(context, {
      fetchArchive: async () => {
        throw new Error("offline");
      },
      openFolder,
      fail,
    });
    expect(openFolder).not.toHaveBeenCalled();
    expect(fail).toHaveBeenCalledWith(expect.any(Error));
    expect(RETRY_ACTION).toBe("Retry");
    expect(OPEN_REPOSITORY_ACTION).toBe("Open repository");
  });

  it("shows the error toast with Retry and repository actions by default", async () => {
    const root = tempRoot();
    const { context } = makeContext(root);
    const message = jest
      .spyOn(vscode.window, "showErrorMessage")
      .mockResolvedValue(undefined as never);
    await openFeatureTour(context, {
      fetchArchive: async () => {
        throw new Error("offline");
      },
    });
    expect(message).toHaveBeenCalledWith(
      expect.stringContaining("offline"),
      RETRY_ACTION,
      OPEN_REPOSITORY_ACTION,
    );
  });

  it("opens the public repository when that action is chosen", async () => {
    const root = tempRoot();
    const { context } = makeContext(root);
    jest
      .spyOn(vscode.window, "showErrorMessage")
      .mockResolvedValue(OPEN_REPOSITORY_ACTION as never);
    const openExternal = jest
      .spyOn(vscode.env, "openExternal")
      .mockResolvedValue(true as never);
    await openFeatureTour(context, {
      fetchArchive: async () => {
        throw new Error("offline");
      },
    });
    expect(openExternal).toHaveBeenCalledWith(
      expect.objectContaining({ toString: expect.any(Function) }),
    );
    expect(FEATURE_TOUR_REPO_URL).toBe(
      "https://github.com/kamransethi/flow-feature-tour",
    );
  });

  it("registers flow.openFeatureTour", () => {
    const root = tempRoot();
    const { context } = makeContext(root);
    const handlers = new Map<string, () => Promise<void>>();
    jest.spyOn(vscode.commands, "registerCommand").mockImplementation(((
      id: string,
      fn: () => Promise<void>,
    ) => {
      handlers.set(id, fn);
      return { dispose: jest.fn() };
    }) as never);
    const { registerFeatureTourCommand } = jest.requireActual(
      "../../features/featureTour",
    ) as typeof import("../../features/featureTour");
    registerFeatureTourCommand(context);
    expect(OPEN_FEATURE_TOUR_COMMAND).toBe("flow.openFeatureTour");
    expect(handlers.has("flow.openFeatureTour")).toBe(true);
    expect(context.subscriptions).toHaveLength(1);
  });
});

describe("feature tour pending-open marker", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    (vscode.workspace as { workspaceFolders: unknown }).workspaceFolders =
      undefined;
  });

  async function waitFor(
    predicate: () => boolean,
    timeoutMs = 3_000,
  ): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (!predicate()) {
      if (Date.now() > deadline) throw new Error("condition timed out");
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }

  function setWorkspaceFolders(...paths: string[]): void {
    (vscode.workspace as { workspaceFolders: unknown }).workspaceFolders =
      paths.map((fsPath) => ({ uri: { fsPath } }));
  }

  function seedTour(root: string) {
    const { context } = makeContext(root);
    const cacheDir = featureTourCacheDir(context);
    fs.mkdirSync(cacheDir, { recursive: true });
    const readme = path.join(cacheDir, FEATURE_TOUR_README);
    const marker = path.join(cacheDir, FEATURE_TOUR_OPEN_MARKER);
    fs.writeFileSync(readme, "# Tour\n");
    fs.writeFileSync(marker, JSON.stringify({ file: FEATURE_TOUR_README }));
    return { context, cacheDir, readme, marker };
  }

  it("consumes the marker in the tour workspace and opens README in the Flow editor", async () => {
    const root = tempRoot();
    const { context, cacheDir, readme, marker } = seedTour(root);
    setWorkspaceFolders(cacheDir);
    const execute = jest
      .spyOn(vscode.commands, "executeCommand")
      .mockResolvedValue(undefined as never);
    await expect(consumeFeatureTourOpenMarker(context)).resolves.toBe(true);
    expect(fs.existsSync(marker)).toBe(false);
    expect(execute).toHaveBeenCalledWith(
      "vscode.openWith",
      expect.objectContaining({ fsPath: readme }),
      "flow.editor",
    );
  });

  it("leaves the marker alone in a workspace that is not the tour cache", async () => {
    const root = tempRoot();
    const { context, marker } = seedTour(root);
    setWorkspaceFolders(path.join(root, "some-other-repo"));
    const execute = jest
      .spyOn(vscode.commands, "executeCommand")
      .mockResolvedValue(undefined as never);
    await expect(consumeFeatureTourOpenMarker(context)).resolves.toBe(false);
    expect(fs.existsSync(marker)).toBe(true);
    expect(execute).not.toHaveBeenCalled();
  });

  it("deletes the marker and fails soft when README.md is missing", async () => {
    const root = tempRoot();
    const { context, cacheDir, marker, readme } = seedTour(root);
    fs.rmSync(readme);
    setWorkspaceFolders(cacheDir);
    const execute = jest
      .spyOn(vscode.commands, "executeCommand")
      .mockResolvedValue(undefined as never);
    const showError = jest.spyOn(vscode.window, "showErrorMessage");
    await expect(consumeFeatureTourOpenMarker(context)).resolves.toBe(false);
    expect(fs.existsSync(marker)).toBe(false);
    expect(execute).not.toHaveBeenCalled();
    expect(showError).not.toHaveBeenCalled();
  });

  it("does nothing when no marker is pending", async () => {
    const root = tempRoot();
    const { context, cacheDir, marker } = seedTour(root);
    fs.rmSync(marker);
    setWorkspaceFolders(cacheDir);
    const execute = jest
      .spyOn(vscode.commands, "executeCommand")
      .mockResolvedValue(undefined as never);
    await expect(consumeFeatureTourOpenMarker(context)).resolves.toBe(false);
    expect(execute).not.toHaveBeenCalled();
  });

  it("opens README from a marker written into an already-open tour window, then cleans up", async () => {
    const root = tempRoot();
    const { context, cacheDir, readme, marker } = seedTour(root);
    fs.rmSync(marker);
    setWorkspaceFolders(cacheDir);
    let onDidCreate: (() => void) | undefined;
    const watcher = {
      onDidCreate: jest.fn((callback: () => void) => {
        onDidCreate = callback;
        return { dispose: jest.fn() };
      }),
      onDidChange: jest.fn(() => ({ dispose: jest.fn() })),
      dispose: jest.fn(),
    };
    jest
      .spyOn(vscode.workspace, "createFileSystemWatcher")
      .mockReturnValue(watcher as unknown as vscode.FileSystemWatcher);
    const execute = jest
      .spyOn(vscode.commands, "executeCommand")
      .mockResolvedValue(undefined as never);
    registerFeatureTourOpenMarker(context);
    const pattern = (vscode.workspace.createFileSystemWatcher as jest.Mock).mock
      .calls[0][0] as { base: { fsPath: string }; pattern: string };
    expect(pattern.base.fsPath).toBe(path.dirname(cacheDir));
    expect(pattern.pattern).toBe(`feature-tour/${FEATURE_TOUR_OPEN_MARKER}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(execute).not.toHaveBeenCalled();

    fs.writeFileSync(
      marker,
      JSON.stringify({ file: FEATURE_TOUR_README, token: "second-run" }),
    );
    onDidCreate?.();
    await waitFor(() => execute.mock.calls.length === 1);
    expect(execute).toHaveBeenCalledWith(
      "vscode.openWith",
      expect.objectContaining({ fsPath: readme }),
      "flow.editor",
    );
    await waitFor(() => !fs.existsSync(marker));
    expect(fs.existsSync(marker)).toBe(false);
  });

  it("clears the marker when openFolder fails", async () => {
    const root = tempRoot();
    const { context } = makeContext(root);
    const cacheDir = featureTourCacheDir(context);
    const marker = path.join(cacheDir, FEATURE_TOUR_OPEN_MARKER);
    const message = jest
      .spyOn(vscode.window, "showErrorMessage")
      .mockResolvedValue(undefined as never);
    await openFeatureTour(context, {
      fetchArchive: async () => makeZip({ [FEATURE_TOUR_README]: "# Tour\n" }),
      openFolder: async () => {
        throw new Error("open failed");
      },
    });
    expect(fs.existsSync(marker)).toBe(false);
    expect(message).toHaveBeenCalledWith(
      expect.stringContaining("open failed"),
    );
  });
});
