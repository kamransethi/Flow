import * as vscode from "vscode";
import {
  getSettingOverrideScopes,
  overrideScopeOf,
  resetSettingOverride,
} from "../../config/settingOverrides";

interface Inspected {
  workspaceValue?: unknown;
  workspaceFolderValue?: unknown;
}

function stubConfig(
  root: Record<string, Inspected>,
  folders: Array<Record<string, Inspected>> = [],
) {
  const rootUpdate = jest.fn(async () => undefined);
  const folderUpdates = folders.map(() => jest.fn(async () => undefined));
  const ws = vscode.workspace as unknown as {
    getConfiguration: jest.Mock;
    workspaceFolders: unknown;
  };
  ws.workspaceFolders = folders.map((_, i) => ({
    uri: { fsPath: `/f${i}`, scheme: "file", path: `/f${i}` },
    name: `f${i}`,
    index: i,
  }));
  ws.getConfiguration.mockImplementation(
    (_section: string, scope?: unknown) => {
      const folderIndex = folders.length
        ? ws.workspaceFolders instanceof Array
          ? (ws.workspaceFolders as Array<{ uri: unknown }>).findIndex(
              (f) => f.uri === scope,
            )
          : -1
        : -1;
      if (folderIndex >= 0) {
        return {
          inspect: (key: string) => folders[folderIndex][key],
          update: folderUpdates[folderIndex],
          get: jest.fn(),
        };
      }
      return {
        inspect: (key: string) => root[key],
        update: rootUpdate,
        get: jest.fn(),
      };
    },
  );
  return { rootUpdate, folderUpdates };
}

describe("overrideScopeOf", () => {
  it("prefers a folder value over a workspace value", () => {
    expect(
      overrideScopeOf({ workspaceValue: 1 }, [{ workspaceFolderValue: 2 }]),
    ).toBe("workspaceFolder");
  });

  it("reports a workspace value", () => {
    expect(overrideScopeOf({ workspaceValue: false }, [])).toBe("workspace");
  });

  it("reports nothing for user and default values", () => {
    expect(overrideScopeOf({}, [undefined, {}])).toBeUndefined();
    expect(overrideScopeOf(undefined, [])).toBeUndefined();
  });
});

describe("settingOverrides against the VS Code configuration", () => {
  afterEach(() => {
    (vscode.workspace as { workspaceFolders: unknown }).workspaceFolders =
      undefined;
  });

  it("lists only keys that have an explicit workspace or folder value", () => {
    stubConfig(
      { a: { workspaceValue: 1 }, b: {}, c: { workspaceValue: undefined } },
      [{ d: { workspaceFolderValue: "x" } }],
    );
    expect(getSettingOverrideScopes(["a", "b", "c", "d"])).toEqual({
      a: "workspace",
      d: "workspaceFolder",
    });
  });

  it("removes the workspace value by writing undefined at workspace scope", async () => {
    const { rootUpdate } = stubConfig({ a: { workspaceValue: 1 } });
    await resetSettingOverride("a");
    expect(rootUpdate).toHaveBeenCalledWith(
      "a",
      undefined,
      vscode.ConfigurationTarget.Workspace,
    );
  });

  it("removes folder values at workspace-folder scope and leaves other folders alone", async () => {
    const { rootUpdate, folderUpdates } = stubConfig({}, [
      { a: { workspaceFolderValue: 1 } },
      { a: {} },
    ]);
    await resetSettingOverride("a");
    expect(rootUpdate).not.toHaveBeenCalled();
    expect(folderUpdates[0]).toHaveBeenCalledWith(
      "a",
      undefined,
      vscode.ConfigurationTarget.WorkspaceFolder,
    );
    expect(folderUpdates[1]).not.toHaveBeenCalled();
  });

  it("does nothing when no override exists", async () => {
    const { rootUpdate } = stubConfig({ a: {} });
    await resetSettingOverride("a");
    expect(rootUpdate).not.toHaveBeenCalled();
  });
});
