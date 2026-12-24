/**
 * storagePaths unit tests
 *
 * Tests the public storagePaths exports that the extension
 * and MCP server both use: JSON storage paths and the FLOW_STORAGE_PATH
 * constant. The workspace hash helper is used to derive expected paths.
 *
 * No filesystem side effects — all paths are computed but not opened.
 */

import { describe, it, expect } from "@jest/globals";
import * as path from "path";
import * as os from "os";
import * as fs from "fs";

let mod: typeof import("../../../core/graph/storagePaths");

async function loadMod() {
  jest.resetModules();
  mod = await import("../../../core/graph/storagePaths");
}

describe("one Flow home (spec 165 part A)", () => {
  const saved = process.env.FLOW_STORAGE_ROOT_OVERRIDE;
  afterEach(() => {
    process.env.FLOW_STORAGE_ROOT_OVERRIDE = saved;
  });

  it("puts graph storage and machine-local state under getFlowHomeDir(), never ~/Documents", async () => {
    delete process.env.FLOW_STORAGE_ROOT_OVERRIDE;
    await loadMod();
    const home = mod.getFlowHomeDir();
    expect(mod.getGlobalStorageRoot()).toBe(path.join(home, "storage"));
    expect(mod.getLocalStateRoot()).toBe(home);
    expect(mod.resolveGraphJsonPath("/Users/me/my-notes")).toBe(
      path.join(home, "storage", "my-notes", "graph.json"),
    );
    const documents = path.join(os.homedir(), "Documents");
    expect(mod.getGlobalStorageRoot().startsWith(documents)).toBe(false);
  });

  it("uses .flow under the OS data directory on every platform", async () => {
    await loadMod();
    expect(
      mod.getFlowHomeDir({
        platform: "win32",
        env: { LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local" },
        home: "C:\\Users\\me",
      }),
    ).toBe("C:\\Users\\me\\AppData\\Local\\.flow");
    expect(mod.getFlowHomeDir({ platform: "darwin", home: "/Users/me" })).toBe(
      "/Users/me/Library/Application Support/.flow",
    );
    expect(
      mod.getFlowHomeDir({
        platform: "linux",
        env: { XDG_DATA_HOME: "/h/.local/share" },
        home: "/h",
      }),
    ).toBe("/h/.local/share/.flow");
  });
});

describe("resolveGraphJsonPath", () => {
  it("resolves to the centralized storage folder named after the workspace folder", async () => {
    await loadMod();
    const ws = "/Users/me/my-notes";
    const expectedRoot =
      process.env.FLOW_STORAGE_ROOT_OVERRIDE ||
      path.join(mod.getFlowHomeDir(), "storage");
    const expectedPath = path.join(expectedRoot, "my-notes", "graph.json");
    expect(mod.resolveGraphJsonPath(ws)).toBe(expectedPath);
  });

  it("different workspace paths produce different graph.json paths", async () => {
    await loadMod();
    const p1 = mod.resolveGraphJsonPath("/Users/me/workspace-a");
    const p2 = mod.resolveGraphJsonPath("/Users/me/workspace-b");
    expect(p1).not.toBe(p2);
  });
});

describe("resolveSearchJsonPath", () => {
  it("resolves to the centralized storage folder named after the workspace folder", async () => {
    await loadMod();
    const ws = "/Users/me/my-notes";
    const expectedRoot =
      process.env.FLOW_STORAGE_ROOT_OVERRIDE ||
      path.join(mod.getFlowHomeDir(), "storage");
    const expectedPath = path.join(expectedRoot, "my-notes", "search.json");
    expect(mod.resolveSearchJsonPath(ws)).toBe(expectedPath);
  });
});

describe("same-named workspaces", () => {
  it("keep the plain name until another path claims it, then get a hash suffix", async () => {
    await loadMod();
    const a = "/Users/me/a/vault";
    const b = "/Users/me/b/vault";
    const plain = path.join(mod.getGlobalStorageRoot(), "vault");
    expect(mod.getWorkspaceStorageDir(a)).toBe(plain);
    mod.claimWorkspaceDir(mod.getWorkspaceStorageDir(a), a);
    expect(fs.existsSync(path.join(plain, ".workspace"))).toBe(true);
    expect(mod.getWorkspaceStorageDir(a)).toBe(plain);
    expect(mod.getWorkspaceStorageDir(b)).toBe(
      path.join(mod.getGlobalStorageRoot(), `vault-${mod.getWorkspaceHash(b)}`),
    );
  });
});

describe("FLOW_STORAGE_PATH", () => {
  it("is the .flow/storage/flow sub-path", async () => {
    await loadMod();
    expect(mod.FLOW_STORAGE_PATH).toBe(path.join(".flow", "storage", "flow"));
  });

  it("does not move graph/search files: they stay in global storage, independent of the workspace folder name", async () => {
    await loadMod();
    const ws = "/Users/me/my-notes";
    const dir = path.join(mod.getGlobalStorageRoot(), "my-notes");
    expect(mod.resolveGraphJsonPath(ws)).toBe(path.join(dir, "graph.json"));
    expect(mod.resolveSearchJsonPath(ws)).toBe(path.join(dir, "search.json"));
    expect(mod.resolveGraphJsonPath(ws)).not.toContain(".flow");
  });
});

describe("spec 153 B5/B6", () => {
  it("editor context lives under the machine-local state root, not Documents", async () => {
    await loadMod();
    const { editorContextPath } =
      await import("../../../core/graph/editorContext");
    const p = editorContextPath("/Users/me/notes");
    expect(p).toContain(`${path.sep}editor-context${path.sep}`);
    expect(p).not.toContain(`${path.sep}Documents${path.sep}`);
  });

  it("hashes a Windows drive letter case-insensitively", async () => {
    await loadMod();
    expect(mod.getWorkspaceHash("C:\\work\\notes")).toBe(
      mod.getWorkspaceHash("c:\\work\\notes"),
    );
    expect(mod.getWorkspaceHash("C:\\work\\notes")).not.toBe(
      mod.getWorkspaceHash("C:\\work\\Notes"),
    );
  });
});
