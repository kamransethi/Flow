import type * as vscode from "vscode";
import { createFlowHomeState } from "../../services/flowHomeState";

function memento() {
  const store = new Map<string, unknown>();
  return {
    get: jest.fn((k: string, d?: unknown) => (store.has(k) ? store.get(k) : d)),
    update: jest.fn((k: string, v: unknown) => {
      store.set(k, v);
      return Promise.resolve();
    }),
    keys: () => [...store.keys()],
    store,
  };
}

function setup() {
  const workspaceState = memento();
  const globalState = memento();
  const context = {
    workspaceState,
    globalState,
  } as unknown as vscode.ExtensionContext;
  return { state: createFlowHomeState(context), workspaceState, globalState };
}

describe("createFlowHomeState (spec 160)", () => {
  it("keeps recent notes per workspace path", async () => {
    const { state, workspaceState } = setup();
    await state.touch("/ws/a", "x.md");
    await state.touch("/ws/a", "y.md");
    await state.touch("/ws/b", "z.md");
    expect(state.recent("/ws/a")).toEqual(["y.md", "x.md"]);
    expect(state.recent("/ws/b")).toEqual(["z.md"]);
    expect(state.recent("/ws/c")).toEqual([]);
    expect(workspaceState.update).toHaveBeenCalledWith(
      "flowHome.recent",
      expect.anything(),
    );
  });

  it("round-trips the tab and sanitises garbage", async () => {
    const { state, workspaceState } = setup();
    expect(state.tab()).toBe("note");
    await state.setTab("workspace");
    expect(state.tab()).toBe("workspace");
    workspaceState.store.set("flowHome.tab", 42);
    expect(state.tab()).toBe("note");
  });

  it("tracks dismissed and walkthrough flags in globalState", async () => {
    const { state, globalState } = setup();
    expect(state.getStarted()).toEqual({
      dismissed: false,
      walkthroughOpened: false,
    });
    await state.setDismissed(true);
    await state.markWalkthroughOpened();
    expect(state.getStarted()).toEqual({
      dismissed: true,
      walkthroughOpened: true,
    });
    expect(globalState.update).toHaveBeenCalledWith(
      "flowHome.getStarted",
      expect.anything(),
    );
    await state.showGetStarted();
    expect(state.getStarted()).toEqual({
      dismissed: false,
      walkthroughOpened: true,
    });
  });

  it("remembers the link scope per workspace and drops one outside it", async () => {
    const { state, workspaceState } = setup();
    expect(state.linkScope(["/ws"])).toBeUndefined();
    await state.setLinkScope("/ws/docs");
    expect(workspaceState.update).toHaveBeenCalledWith(
      "flowHome.linkScope",
      "/ws/docs",
    );
    expect(state.linkScope(["/ws"])).toBe("/ws/docs");
    expect(state.linkScope(["/other"])).toBeUndefined();
    await state.setLinkScope(undefined);
    expect(state.linkScope(["/ws"])).toBeUndefined();
  });
});
