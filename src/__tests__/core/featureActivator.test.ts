import type * as vscode from "vscode";
import { activateFeatures } from "../../core/featureActivator";
import type { FeatureActivator } from "../../core/featureActivator";
import { logError } from "../../core/logger";

jest.mock("../../core/logger", () => ({
  logError: jest.fn(),
}));

function makeContext(): vscode.ExtensionContext {
  return { subscriptions: [] } as unknown as vscode.ExtensionContext;
}

describe("activateFeatures", () => {
  beforeEach(() => jest.clearAllMocks());

  it("activates in list order", () => {
    const seen: string[] = [];
    const list: FeatureActivator[] = ["a", "b", "c"].map((id) => ({
      id,
      activate: () => {
        seen.push(id);
      },
    }));

    activateFeatures(list, makeContext());

    expect(seen).toEqual(["a", "b", "c"]);
  });

  it("starts the next activator without waiting for an async one", () => {
    const seen: string[] = [];
    const list: FeatureActivator[] = [
      {
        id: "slow",
        activate: async () => {
          await new Promise((resolve) => setTimeout(resolve, 20));
          seen.push("slow-done");
        },
      },
      {
        id: "next",
        activate: () => {
          seen.push("next");
        },
      },
    ];

    activateFeatures(list, makeContext());

    expect(seen).toEqual(["next"]);
  });

  it("subscribe pushes disposables onto the extension context", () => {
    const context = makeContext();
    const disposable = { dispose: jest.fn() };

    activateFeatures(
      [{ id: "x", activate: (ctx) => ctx.subscribe(disposable) }],
      context,
    );

    expect(context.subscriptions).toEqual([disposable]);
  });

  it("passes the extension context through", () => {
    const context = makeContext();
    let received: vscode.ExtensionContext | undefined;

    activateFeatures(
      [
        {
          id: "x",
          activate: (ctx) => {
            received = ctx.extensionContext;
          },
        },
      ],
      context,
    );

    expect(received).toBe(context);
  });

  it("logs a rejected async activator and keeps going", async () => {
    const seen: string[] = [];
    const list: FeatureActivator[] = [
      { id: "bad", activate: () => Promise.reject(new Error("boom")) },
      {
        id: "good",
        activate: () => {
          seen.push("good");
        },
      },
    ];

    activateFeatures(list, makeContext());
    await Promise.resolve();
    await Promise.resolve();

    expect(seen).toEqual(["good"]);
    expect(logError).toHaveBeenCalledWith(
      "[Activation][bad]",
      expect.stringContaining("boom"),
      { toast: false },
    );
  });

  it("lets a synchronous throw propagate", () => {
    const list: FeatureActivator[] = [
      {
        id: "bad",
        activate: () => {
          throw new Error("sync boom");
        },
      },
    ];

    expect(() => activateFeatures(list, makeContext())).toThrow("sync boom");
  });
});
