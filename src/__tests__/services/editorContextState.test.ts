/** @jest-environment node */
/**
 * Spec 140 AC8: the host writes editor-context.json (atomically, with a
 * timestamp), throttled on selection change, and clears it when the last Flow
 * editor closes.
 *
 * Contract this test pins:
 *   src/services/editorContextState.ts exports
 *     writeEditorContextState(workspacePath, state): Promise<void>
 *     clearEditorContextState(workspacePath): Promise<void>
 *   MessageType.EDITOR_CONTEXT_CHANGED = "editorContextChanged", payload
 *     { file, headingPath, cursorLine, selection?, block? }, handled by
 *     src/editor/handlers/editorContextHandler.ts (`plugin: HostPlugin`),
 *     which throttles writes (leading + trailing, bounded rate).
 *   MessageType.EDITOR_CONTEXT_CLEARED = "editorContextCleared": the webview
 *     says the last Flow editor closed; the file is removed.
 */
import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { Uri } from "../../__mocks__/vscode";
import {
  createToolFixture,
  type ToolFixture,
} from "../helpers/flowToolFixture";
import {
  EDITOR_CONTEXT_FILE,
  sampleState,
} from "../helpers/editorContextState";
import { buildTestContext, makeRouter } from "../helpers/testProviderContext";
import type { HostPluginContext } from "../../editor/hostPlugin";
import type { MessageRouter } from "../../editor/messageRouter";

jest.mock("../../core/logger", () => ({
  logInfo: jest.fn(),
  logWarn: jest.fn(),
  logError: jest.fn(),
}));

interface StateModule {
  writeEditorContextState(ws: string, state: unknown): Promise<void>;
  clearEditorContextState(ws: string): Promise<void>;
}
const stateModule = (): StateModule =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("../../services/editorContextState") as StateModule;

let fx: ToolFixture;
const stateFile = () => path.join(fx.flowDir, EDITOR_CONTEXT_FILE);

beforeEach(() => {
  fx = createToolFixture();
});
afterEach(() => {
  jest.useRealTimers();
  fx.cleanup();
});

describe("editorContextState writer", () => {
  it("writes valid JSON with the state and a fresh timestamp", async () => {
    const before = Date.now();
    await stateModule().writeEditorContextState(fx.ws, sampleState(fx.ws));
    const written = JSON.parse(fs.readFileSync(stateFile(), "utf8"));
    expect(written.file).toContain("roadmap.md");
    expect(written.selection.text).toBe("See [[q3-plan]]");
    expect(Date.parse(written.updatedAt)).toBeGreaterThanOrEqual(before - 1000);
  });

  it("is atomic: no temp file is left behind", async () => {
    await stateModule().writeEditorContextState(fx.ws, sampleState(fx.ws));
    const leftovers = fs
      .readdirSync(fx.flowDir)
      .filter((f) => f.includes("editor-context") && f !== EDITOR_CONTEXT_FILE);
    expect(leftovers).toEqual([]);
  });

  it("overwrites the previous state", async () => {
    const m = stateModule();
    await m.writeEditorContextState(
      fx.ws,
      sampleState(fx.ws, { cursorLine: 1 }),
    );
    await m.writeEditorContextState(
      fx.ws,
      sampleState(fx.ws, { cursorLine: 9 }),
    );
    expect(JSON.parse(fs.readFileSync(stateFile(), "utf8")).cursorLine).toBe(9);
  });

  it("clear removes the file and tolerates a missing one", async () => {
    const m = stateModule();
    await m.writeEditorContextState(fx.ws, sampleState(fx.ws));
    await m.clearEditorContextState(fx.ws);
    expect(fs.existsSync(stateFile())).toBe(false);
    await expect(m.clearEditorContextState(fx.ws)).resolves.toBeUndefined();
  });
});

describe("editorContextHandler", () => {
  const CHANGED = "editorContextChanged";
  const CLEARED = "editorContextCleared";
  const folders = vscode.workspace as unknown as { workspaceFolders: unknown };

  function register() {
    const { plugin } =
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require("../../editor/handlers/editorContextHandler") as {
        plugin: { register(r: MessageRouter, c: HostPluginContext): void };
      };
    const router = makeRouter();
    plugin.register(
      router as unknown as MessageRouter,
      {} as HostPluginContext,
    );
    return router;
  }

  beforeEach(() => {
    folders.workspaceFolders = [
      { uri: Uri.file(fx.ws), name: "vault", index: 0 },
    ];
  });
  afterEach(() => {
    folders.workspaceFolders = undefined;
  });

  const payload = (cursorLine: number) => ({
    type: CHANGED,
    file: path.join(fx.ws, "roadmap.md"),
    headingPath: ["Roadmap"],
    cursorLine,
    selection: { text: "x", startLine: cursorLine, endLine: cursorLine },
  });

  it("registers both messages", () => {
    const router = register();
    expect(router.handlers.has(CHANGED)).toBe(true);
    expect(router.handlers.has(CLEARED)).toBe(true);
  });

  it("writes the file when the selection changes", async () => {
    jest.useFakeTimers();
    const router = register();
    await router.dispatch(CHANGED, payload(3), buildTestContext());
    await jest.advanceTimersByTimeAsync(1000);
    expect(JSON.parse(fs.readFileSync(stateFile(), "utf8")).cursorLine).toBe(3);
  });

  it("throttles a burst: the last state wins and writes are bounded", async () => {
    jest.useFakeTimers();
    const renameSpy = jest.spyOn(fs.promises, "rename");
    const router = register();
    for (let i = 1; i <= 20; i++) {
      await router.dispatch(CHANGED, payload(i), buildTestContext());
    }
    await jest.advanceTimersByTimeAsync(1000);
    expect(JSON.parse(fs.readFileSync(stateFile(), "utf8")).cursorLine).toBe(
      20,
    );
    expect(renameSpy.mock.calls.length).toBeLessThanOrEqual(3);
    renameSpy.mockRestore();
  });

  it("removes the file when the last Flow editor closes", async () => {
    jest.useFakeTimers();
    const router = register();
    await router.dispatch(CHANGED, payload(3), buildTestContext());
    await jest.advanceTimersByTimeAsync(1000);
    expect(fs.existsSync(stateFile())).toBe(true);
    await router.dispatch(CLEARED, { type: CLEARED }, buildTestContext());
    await jest.advanceTimersByTimeAsync(1000);
    expect(fs.existsSync(stateFile())).toBe(false);
  });

  it("does not write a pending change after the clear", async () => {
    jest.useFakeTimers();
    const router = register();
    await router.dispatch(CHANGED, payload(3), buildTestContext());
    await router.dispatch(CLEARED, { type: CLEARED }, buildTestContext());
    await jest.advanceTimersByTimeAsync(2000);
    expect(fs.existsSync(stateFile())).toBe(false);
  });

  describe("two Flow editors, closed by the host (no webview message)", () => {
    const ctxFor = (name: string) => {
      const c = buildTestContext();
      (c.document as unknown as { uri: unknown }).uri = Uri.file(
        path.join(fx.ws, name),
      );
      return c;
    };
    const release = async (name: string) => {
      const { releaseEditorContext } =
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        require("../../editor/handlers/editorContextHandler") as {
          releaseEditorContext(key: string): Promise<void>;
        };
      await releaseEditorContext(Uri.file(path.join(fx.ws, name)).toString());
    };

    it("keeps the file while one stays open, then removes it", async () => {
      jest.useFakeTimers();
      const router = register();
      await router.dispatch(CHANGED, payload(3), ctxFor("roadmap.md"));
      await jest.advanceTimersByTimeAsync(1000);
      await router.dispatch(
        CHANGED,
        { ...payload(7), file: path.join(fx.ws, "okrs.md") },
        ctxFor("okrs.md"),
      );
      await jest.advanceTimersByTimeAsync(1000);
      expect(JSON.parse(fs.readFileSync(stateFile(), "utf8")).cursorLine).toBe(
        7,
      );

      // The active editor (okrs) closes: the file falls back to roadmap.
      await release("okrs.md");
      expect(JSON.parse(fs.readFileSync(stateFile(), "utf8")).cursorLine).toBe(
        3,
      );

      // The last one closes: the file is gone.
      await release("roadmap.md");
      expect(fs.existsSync(stateFile())).toBe(false);
    });

    it("closing a non-active editor leaves the file untouched", async () => {
      jest.useFakeTimers();
      const router = register();
      await router.dispatch(CHANGED, payload(3), ctxFor("roadmap.md"));
      await jest.advanceTimersByTimeAsync(1000);
      await router.dispatch(
        CHANGED,
        { ...payload(7), file: path.join(fx.ws, "okrs.md") },
        ctxFor("okrs.md"),
      );
      await jest.advanceTimersByTimeAsync(1000);
      await release("roadmap.md");
      expect(JSON.parse(fs.readFileSync(stateFile(), "utf8")).cursorLine).toBe(
        7,
      );
      await release("okrs.md");
      expect(fs.existsSync(stateFile())).toBe(false);
    });
  });
});
