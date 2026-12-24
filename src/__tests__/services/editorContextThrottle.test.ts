/** @jest-environment node */
/**
 * Spec 140 AC8: a burst of selection changes writes the state file a bounded
 * number of times (leading plus trailing), and the last state wins.
 */
import * as fs from "fs";
import * as vscode from "vscode";
import { Uri } from "../../__mocks__/vscode";
import {
  createToolFixture,
  type ToolFixture,
} from "../helpers/flowToolFixture";
import { buildTestContext, makeRouter } from "../helpers/testProviderContext";
import type { HostPluginContext } from "../../editor/hostPlugin";
import type { MessageRouter } from "../../editor/messageRouter";

jest.mock("../../core/logger", () => ({
  logInfo: jest.fn(),
  logWarn: jest.fn(),
  logError: jest.fn(),
}));

jest.mock("../../services/editorContextState", () => {
  const actual = jest.requireActual("../../services/editorContextState");
  return {
    ...actual,
    writeEditorContextState: jest.fn(actual.writeEditorContextState),
  };
});

let fx: ToolFixture;
const folders = vscode.workspace as unknown as { workspaceFolders: unknown };

beforeEach(() => {
  fx = createToolFixture();
  folders.workspaceFolders = [
    { uri: Uri.file(fx.ws), name: "vault", index: 0 },
  ];
});
afterEach(() => {
  jest.useRealTimers();
  folders.workspaceFolders = undefined;
  fx.cleanup();
});

it("writes at most twice for a burst of twenty changes", async () => {
  jest.useFakeTimers();
  const state = jest.requireMock("../../services/editorContextState") as {
    writeEditorContextState: jest.Mock;
  };
  state.writeEditorContextState.mockClear();
  const { plugin } =
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("../../editor/handlers/editorContextHandler") as {
      plugin: { register(r: MessageRouter, c: HostPluginContext): void };
    };
  const router = makeRouter();
  plugin.register(router as unknown as MessageRouter, {} as HostPluginContext);
  for (let i = 1; i <= 20; i++) {
    await router.dispatch(
      "editorContextChanged",
      {
        type: "editorContextChanged",
        file: `${fx.ws}/roadmap.md`,
        headingPath: [],
        cursorLine: i,
      },
      buildTestContext(),
    );
  }
  await jest.advanceTimersByTimeAsync(1000);
  expect(state.writeEditorContextState).toHaveBeenCalledTimes(2);
  expect(
    JSON.parse(fs.readFileSync(`${fx.flowDir}/editor-context.json`, "utf8"))
      .cursorLine,
  ).toBe(20);
});

it("adds the frontmatter's lines to the reported cursor line", async () => {
  const { plugin } =
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("../../editor/handlers/editorContextHandler") as {
      plugin: { register(r: MessageRouter, c: HostPluginContext): void };
    };
  const router = makeRouter();
  plugin.register(router as unknown as MessageRouter, {} as HostPluginContext);
  const ctx = buildTestContext();
  (ctx.document.getText as jest.Mock).mockReturnValue(
    "---\ntitle: A\n---\n# T\n",
  );
  await router.dispatch(
    "editorContextChanged",
    {
      type: "editorContextChanged",
      file: `${fx.ws}/roadmap.md`,
      headingPath: [],
      cursorLine: 2,
    },
    ctx,
  );
  const written = JSON.parse(
    fs.readFileSync(`${fx.flowDir}/editor-context.json`, "utf8"),
  );
  expect(written.cursorLine).toBe(5);
});
