import { handleLinkIgnoreChange } from "../../../features/activation/linkHealth";
import type { LinkHealthDeps } from "../../../features/flow/linkGuardian/linkHealthStore";

const showWarningWithActions = jest.fn();
jest.mock("../../../features/notifications", () => ({
  showWarningWithActions: (...args: unknown[]) =>
    showWarningWithActions(...args),
}));
jest.mock("../../../features/flow/index", () => ({
  getWikilinkDatabase: jest.fn(),
  flowIndexService: {},
}));

function makeDeps(saves: string[]): LinkHealthDeps {
  return {
    workspacePaths: () => ["/ws1", "/ws2"],
    getDb: (ws: string) => ({ scheduleSave: () => saves.push(ws) }),
  } as unknown as LinkHealthDeps;
}

describe("linkHealth activation: ignore list wiring (spec 155)", () => {
  beforeEach(() => showWarningWithActions.mockReset());

  it("refreshes the store and schedules a graph save for each workspace", () => {
    const store = { refresh: jest.fn() };
    const saves: string[] = [];
    handleLinkIgnoreChange({ text: "a/", skipped: [] }, store, makeDeps(saves));
    expect(store.refresh).toHaveBeenCalledTimes(1);
    expect(saves).toEqual(["/ws1", "/ws2"]);
    expect(showWarningWithActions).not.toHaveBeenCalled();
  });

  it("shows one notice listing every skipped line", () => {
    const store = { refresh: jest.fn() };
    handleLinkIgnoreChange(
      {
        text: "[\n!",
        skipped: [
          { line: 1, text: "[", reason: "unclosed bracket" },
          { line: 2, text: "!", reason: "empty negation" },
        ],
      },
      store,
      makeDeps([]),
    );
    expect(showWarningWithActions).toHaveBeenCalledTimes(1);
    const message = String(showWarningWithActions.mock.calls[0][0]);
    expect(message).toContain("line 1");
    expect(message).toContain("line 2");
  });
});
