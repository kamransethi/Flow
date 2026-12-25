import * as vscode from "vscode";
import {
  computeSpellCheckStatus,
  initializeSpellCheckStatusBar,
} from "../../features/spellcheck/spellCheckStatusBar";
import {
  getFlowStatus,
  resetFlowStatusForTests,
} from "../../services/flowStatusState";

// Spell-check state feeds the Writing status item and view (spec 125).

beforeEach(() => resetFlowStatusForTests());

describe("computeSpellCheckStatus", () => {
  it("maps the settings to the Writing slice", () => {
    expect(
      computeSpellCheckStatus({
        spellCheckEnabled: false,
        spellCheckLanguage: "",
        spellCheckUserDictionary: ["Kubernetes", "Tracker"],
      }),
    ).toEqual({
      spellCheckEnabled: false,
      spellCheckLanguage: "en-US",
      userDictionaryCount: 2,
    });
  });
});

describe("initializeSpellCheckStatusBar", () => {
  it("publishes the state, registers the toggle and creates no status bar item", () => {
    const registered = new Map<string, () => unknown>();
    (vscode.commands.registerCommand as jest.Mock).mockImplementation(
      (id: string, cb: () => unknown) => {
        registered.set(id, cb);
        return { dispose: jest.fn() };
      },
    );
    (vscode.window.createStatusBarItem as jest.Mock).mockClear();
    const update = jest.fn();
    (vscode.workspace.getConfiguration as jest.Mock).mockImplementation(() => ({
      get: (key: string, def?: unknown) =>
        key === "spellCheck.enabled" ? true : def,
      update,
    }));

    initializeSpellCheckStatusBar({
      subscriptions: { push: jest.fn() },
    } as unknown as vscode.ExtensionContext);

    expect(vscode.window.createStatusBarItem).not.toHaveBeenCalled();
    expect(getFlowStatus().writing.spellCheckEnabled).toBe(true);

    void registered.get("flow.spellCheck.toggle")?.();
    expect(update).toHaveBeenCalledWith(
      "spellCheck.enabled",
      false,
      vscode.ConfigurationTarget.Global,
    );
  });
});
