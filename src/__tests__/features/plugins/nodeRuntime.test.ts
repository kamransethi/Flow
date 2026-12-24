import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import { invokeNodePlugin } from "../../../features/plugins/nodeRuntime";
import type { ExternalPlugin } from "../../../features/plugins/registry";

let pluginDir: string;

beforeEach(() => {
  pluginDir = fs.mkdtempSync(path.join(os.tmpdir(), "node-plugin-test-"));
  jest.clearAllMocks();
});

afterEach(() => {
  fs.rmSync(pluginDir, { recursive: true, force: true });
});

function makePlugin(entryFile: string): ExternalPlugin {
  return {
    source: "external",
    manifestDir: pluginDir,
    projectDir: pluginDir,
    manifest: {
      manifestVersion: 1,
      id: "hello",
      displayName: "Hello Plugin",
      runtime: "node",
      entry: entryFile,
      commands: [{ id: "sayHello", title: "Say Hello" }],
    },
  };
}

describe("invokeNodePlugin", () => {
  it("requires the entry module and calls invoke() with the command id and context", async () => {
    fs.writeFileSync(
      path.join(pluginDir, "index.js"),
      `module.exports = { invoke: async (commandId, ctx) => { ctx.showInformationMessage("ran " + commandId + " on " + ctx.filePath); } };`,
    );

    await invokeNodePlugin(makePlugin("index.js"), "sayHello", "/tmp/x.txt");

    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
      "ran sayHello on /tmp/x.txt",
    );
  });

  it("catches a synchronous throw and shows a scoped error instead of rethrowing (FR-018)", async () => {
    fs.writeFileSync(
      path.join(pluginDir, "index.js"),
      `module.exports = { invoke: () => { throw new Error("sync boom"); } };`,
    );

    await expect(
      invokeNodePlugin(makePlugin("index.js"), "sayHello", undefined),
    ).resolves.toBeUndefined();

    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      expect.stringContaining("sync boom"),
    );
  });

  it("catches a rejected promise and shows a scoped error instead of rethrowing (FR-018)", async () => {
    fs.writeFileSync(
      path.join(pluginDir, "index.js"),
      `module.exports = { invoke: async () => { throw new Error("async boom"); } };`,
    );

    await expect(
      invokeNodePlugin(makePlugin("index.js"), "sayHello", undefined),
    ).resolves.toBeUndefined();

    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      expect.stringContaining("async boom"),
    );
  });

  it("routes a contained failure to onError when supplied", async () => {
    fs.writeFileSync(
      path.join(pluginDir, "index.js"),
      `module.exports = { invoke: async () => { throw new Error("boom"); } };`,
    );
    const errors: string[] = [];

    await invokeNodePlugin(
      makePlugin("index.js"),
      "sayHello",
      undefined,
      undefined,
      (_error, message) => errors.push(message),
    );

    expect(errors).toEqual(["boom"]);
    expect(vscode.window.showErrorMessage).not.toHaveBeenCalled();
  });

  it("routes reportProgress/reportResult through onMessage and returns the result (spec 111)", async () => {
    fs.writeFileSync(
      path.join(pluginDir, "index.js"),
      `module.exports = { invoke: async (commandId, ctx) => {
         ctx.reportProgress("working");
         ctx.reportResult({ type: "result", status: "success", message: "ok" });
       } };`,
    );

    const messages: unknown[] = [];
    const result = await invokeNodePlugin(
      makePlugin("index.js"),
      "sayHello",
      undefined,
      (m) => messages.push(m),
    );

    expect(messages).toEqual([
      { type: "progress", message: "working", increment: undefined },
      { type: "result", status: "success", message: "ok" },
    ]);
    expect(result).toEqual({
      type: "result",
      status: "success",
      message: "ok",
    });
  });
});
