import type * as vscode from "vscode";
import { registerUpdateStatusBar } from "../../features/updateStatusBar";
import type { UpdateChecker } from "../../services/updateChecker";
import type { AutoInstaller } from "../../services/autoInstaller";
import type { UpdateState, InstallerState } from "../../services/updateTypes";
import {
  getFlowStatus,
  resetFlowStatusForTests,
} from "../../services/flowStatusState";

// The update state feeds the Updates status item (flow.status.updates); its
// presentation (hidden unless an update is available, install/reload click)
// is tested in src/__tests__/features/flowStatusModel.test.ts.

function fakeSource<S>(initial: S) {
  let listener: ((s: S) => void) | undefined;
  const source = {
    state: initial,
    onStateChange: (l: (s: S) => void) => {
      listener = l;
      return { dispose: jest.fn() };
    },
    set(next: S) {
      source.state = next;
      listener?.(next);
    },
  };
  return source;
}

describe("registerUpdateStatusBar", () => {
  beforeEach(() => resetFlowStatusForTests());

  it("publishes checker and installer state, initially and on every change", () => {
    const checker = fakeSource<UpdateState>({ state: "idle" });
    const installer = fakeSource<InstallerState>({ state: "idle" });
    const context = { subscriptions: [] } as unknown as vscode.ExtensionContext;
    registerUpdateStatusBar(
      checker as unknown as UpdateChecker,
      installer as unknown as AutoInstaller,
      context,
    );
    expect(getFlowStatus().updates.checker).toEqual({ state: "idle" });

    checker.set({ state: "available", version: "v2", releaseUrl: "https://x" });
    expect(getFlowStatus().updates.checker.state).toBe("available");

    installer.set({ state: "installed", version: "v2" });
    expect(getFlowStatus().updates.installer).toEqual({
      state: "installed",
      version: "v2",
    });
    expect(context.subscriptions).toHaveLength(2);
  });
});
