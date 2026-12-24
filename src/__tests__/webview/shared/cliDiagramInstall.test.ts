/** @jest-environment jsdom */
import type { CliDiagramError } from "../../../shared/cliDiagramTypes";
import { cliDiagramErrorModel } from "../../../webview/shared/cliDiagramInstall";

function missingError(
  overrides: Partial<CliDiagramError> = {},
): CliDiagramError {
  return {
    code: "not-installed",
    message: "D2 CLI is not installed",
    reason: "d2 was not found on PATH",
    diagnostics: [],
    formatId: "d2",
    cliName: "D2",
    docsUrl: "https://d2lang.com/tour/install",
    ...overrides,
  };
}

const callbacks = () => ({
  onOpenDocs: jest.fn(),
  onCheckAgain: jest.fn(),
});

beforeEach(() => jest.clearAllMocks());

describe("cli diagram error model", () => {
  it("offers Check again and the download page for a missing CLI", () => {
    const cb = callbacks();
    const model = cliDiagramErrorModel(missingError(), cb);
    expect(model.message).toBe("D2 CLI is not installed");
    expect(model.reason).toBe("d2 was not found on PATH");
    expect(model.hint).toBe(
      "Install it from the download page or your package manager, then choose Check again.",
    );
    expect(model.actions.map((a) => a.label)).toEqual([
      "Check again",
      "Open download page",
    ]);
    expect(model.actions[0].variant).toBe("ghost");
    expect(model.actions[1].variant).toBe("secondary");
    model.actions[0].onClick();
    model.actions[1].onClick();
    expect(cb.onCheckAgain).toHaveBeenCalled();
    expect(cb.onOpenDocs).toHaveBeenCalled();
  });

  it("keeps Check again alone when the format has no download page", () => {
    const model = cliDiagramErrorModel(
      missingError({ docsUrl: undefined }),
      callbacks(),
    );
    expect(model.actions.map((a) => a.label)).toEqual(["Check again"]);
    expect(model.hint).toBe("Install it, then choose Check again.");
  });

  it("never offers a managed install action", () => {
    const model = cliDiagramErrorModel(missingError(), callbacks());
    expect(model.actions.map((a) => a.label)).not.toContain("Install D2");
    expect(model).not.toHaveProperty("progress");
  });

  it("keeps render errors on the existing retry path", () => {
    const cb = { ...callbacks(), onRetryRender: jest.fn() };
    const model = cliDiagramErrorModel(
      {
        code: "render-failed",
        message: "D2 could not render this diagram",
        reason: "line 2: bad edge",
        diagnostics: [],
        formatId: "d2",
        cliName: "D2",
      },
      cb,
    );
    expect(model.actions.map((a) => a.label)).toEqual(["Retry"]);
    model.actions[0].onClick();
    expect(cb.onRetryRender).toHaveBeenCalled();
  });

  it("offers Edit diagram for fence render errors", () => {
    const cb = { ...callbacks(), onEditDiagram: jest.fn() };
    const model = cliDiagramErrorModel(
      {
        code: "timeout",
        message: "Graphviz DOT took too long to render",
        reason: "dot timed out",
        diagnostics: [],
        formatId: "dot",
        cliName: "Graphviz DOT",
      },
      cb,
    );
    expect(model.actions.map((a) => a.label)).toEqual(["Edit diagram"]);
    expect(model.hint).toContain("Fix the source");
  });
});
