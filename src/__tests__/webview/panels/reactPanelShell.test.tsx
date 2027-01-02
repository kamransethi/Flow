/** @jest-environment jsdom */

/**
 * BPMN, Drawing and Spreadsheet panels render exactly one PanelShell, with the
 * primary action last in the actions slot (ADR 0004, Phase 3).
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MessageType } from "../../../shared/messageTypes";
import { installDialogPolyfill } from "../../helpers/dialogPolyfill";

installDialogPolyfill();

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const posted: Array<Record<string, unknown>> = [];
jest.mock("../../../webview/utils/vscodeApi", () => ({
  getVscodeApi: () => ({
    postMessage: (m: Record<string, unknown>) => posted.push(m),
  }),
}));

jest.mock("bpmn-js/lib/Modeler", () => ({
  __esModule: true,
  default: class {
    importXML = async () => undefined;
    get = (name: string) => {
      if (name === "selection")
        return { get: () => [], select: () => undefined };
      if (name === "elementRegistry") {
        return { get: () => undefined, getAll: () => [] };
      }
      if (name === "canvas") {
        return {
          zoom: () => undefined,
          viewbox: () => ({ x: 0, y: 0, width: 100, height: 100 }),
        };
      }
      return undefined;
    };
    on = () => undefined;
    off = () => undefined;
    destroy = () => undefined;
    saveXML = async () => ({ xml: "<x/>" });
    saveSVG = async () => ({ svg: "<svg/>" });
  },
}));

jest.mock("@excalidraw/excalidraw/dist/prod/index.css", () => ({}), {
  virtual: true,
});
let mockExcalidrawThrows = false;
jest.mock("@excalidraw/excalidraw", () => {
  const MainMenu = Object.assign(() => null, {
    DefaultItems: new Proxy({}, { get: () => () => null }),
  });
  return {
    Excalidraw: (props: { excalidrawAPI?: (api: unknown) => void }) => {
      if (mockExcalidrawThrows) throw new Error("Excalidraw crashed");
      props.excalidrawAPI?.({
        getSceneElements: () => [],
        getSceneElementsIncludingDeleted: () => [],
        getAppState: () => ({}),
        getFiles: () => ({}),
        updateScene: jest.fn(),
        addFiles: jest.fn(),
      });
      return <div className="excalidraw" />;
    },
    FONT_FAMILY: { Helvetica: 2, Nunito: 6 },
    MainMenu,
    serializeAsJSON: () => "{}",
    exportToSvg: async () => document.createElementNS("", "svg"),
    convertToExcalidrawElements: (e: unknown) => e,
  };
});
const mockParseMermaid = jest.fn();
jest.mock("@excalidraw/mermaid-to-excalidraw", () => ({
  parseMermaidToExcalidraw: (...args: unknown[]) => mockParseMermaid(...args),
}));

let mockModel: unknown = null;
let mockModelError: string | null = null;
const mockRetry = jest.fn();
let mockCsv = "a,b";
jest.mock("../../../webview/spreadsheet-panel/useIronCalcModel", () => ({
  useIronCalcModel: () => ({
    model: mockModel,
    refreshId: 0,
    error: mockModelError,
    retry: mockRetry,
  }),
}));
jest.mock("@ironcalc/workbook", () => ({ IronCalc: () => null }));
jest.mock("../../../webview/spreadsheet-panel/csvModelBridge", () => ({
  exportCsvFromModel: () => mockCsv,
  exportMetaFromModel: () => ({}),
}));
jest.mock("../../../webview/extensions/contentRenderers/ironCalcEmbed", () => ({
  bytesToBase64: () => "",
}));

import { BpmnApp } from "../../../webview/bpmn-panel/BpmnApp";
import { ExcalidrawApp } from "../../../webview/excalidraw-panel/ExcalidrawApp";
import { SpreadsheetApp } from "../../../webview/spreadsheet-panel/SpreadsheetApp";

let host: HTMLDivElement;
let root: Root;

async function mount(node: React.ReactElement): Promise<void> {
  await act(async () => {
    root.render(node);
  });
}

function actionLabels(): string[] {
  return Array.from(
    host.querySelectorAll('[data-slot="actions"] button .ui-button-label'),
  ).map((n) => n.textContent ?? "");
}

beforeEach(() => {
  posted.length = 0;
  mockModel = null;
  mockModelError = null;
  mockCsv = "a,b";
  mockRetry.mockClear();
  mockExcalidrawThrows = false;
  document.title = "";
  (window as unknown as { vscode: unknown }).vscode = {
    postMessage: (m: Record<string, unknown>) => posted.push(m),
  };
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  delete (window as unknown as { vscode?: unknown }).vscode;
});

describe("BpmnApp", () => {
  const post = (m: unknown) => posted.push(m as Record<string, unknown>);

  it("block mode: one PanelShell with Cancel then Apply to note last", async () => {
    document.title = "BPMN process \u2014 notes.md";
    await mount(
      <BpmnApp content="<x/>" requestId="r1" mode="block" post={post} />,
    );
    expect(host.querySelectorAll(".ui-panel-shell")).toHaveLength(1);
    expect(host.querySelector(".ui-panel-shell-name")?.textContent).toBe(
      "BPMN process",
    );
    expect(host.querySelector(".ui-panel-shell-file")?.textContent).toBe(
      "notes.md",
    );
    expect(actionLabels()).toEqual(["Cancel", "Apply to note"]);
    expect(
      host.querySelector(
        '[data-slot="actions"] .ui-overflow-item:last-child button',
      )?.className,
    ).toContain("ui-button-primary");
    expect(host.querySelector(".bpmn-panel-btn")).toBeNull();
  });

  it("block mode: Cancel posts cancel", async () => {
    await mount(
      <BpmnApp content="<x/>" requestId="r1" mode="block" post={post} />,
    );
    const cancel = host.querySelector<HTMLButtonElement>(
      '[data-slot="actions"] button',
    );
    await act(async () => cancel?.click());
    expect(posted).toContainEqual({
      type: MessageType.MODELER_PANEL_CANCEL,
      format: "bpmn",
    });
  });

  it("file mode: Save in actions with a Saved tag (no Cancel / Apply)", async () => {
    document.title = "BPMN process \u2014 flow.bpmn";
    await mount(
      <BpmnApp content="<x/>" requestId="r1" mode="file" post={post} />,
    );
    expect(actionLabels()).toEqual(["Save"]);
    const tag = host.querySelector<HTMLElement>(".ui-panel-shell-tag");
    expect(tag?.hidden).toBe(false);
    expect(tag?.textContent).toBe("Saved");
    expect(
      host.querySelector<HTMLElement>('[data-slot="actions"]')?.hidden,
    ).toBe(false);
  });
});

describe("ExcalidrawApp", () => {
  it("renders one PanelShell titled 'Drawing' with the file name", async () => {
    document.title = "Drawing \u2014 notes.md";
    await mount(<ExcalidrawApp snapshot="" requestId="r" theme="light" />);
    expect(host.querySelectorAll(".ui-panel-shell")).toHaveLength(1);
    expect(host.querySelector(".ui-panel-shell-name")?.textContent).toBe(
      "Drawing",
    );
    expect(host.querySelector(".ui-panel-shell-file")?.textContent).toBe(
      "notes.md",
    );
    expect(actionLabels()).toEqual(["Cancel", "Apply to note"]);
    expect(host.querySelector(".excalidraw")).not.toBeNull();
    expect(host.querySelector(".ui-panel-status")).toBeNull();
  });

  it("file mode shows Save instead of Cancel / Apply", async () => {
    document.title = "Drawing \u2014 sketch.excalidraw";
    await mount(
      <ExcalidrawApp snapshot="" requestId="r" theme="light" mode="file" />,
    );
    expect(actionLabels()).toEqual(["Save"]);
    expect(host.querySelector(".ui-panel-shell-file")?.textContent).toBe(
      "sketch.excalidraw",
    );
    expect(
      host.querySelector<HTMLElement>('[data-slot="overflow"]')?.hidden,
    ).toBe(true);
    expect(host.querySelector<HTMLElement>(".ui-menu-trigger")?.hidden).toBe(
      true,
    );
  });

  it("shows a loading status while a Mermaid diagram converts", async () => {
    mockParseMermaid.mockReturnValue(new Promise(() => undefined));
    await mount(
      <ExcalidrawApp
        snapshot=""
        mermaidSource="graph TD; A-->B"
        requestId="r"
        theme="light"
      />,
    );
    expect(host.querySelector(".ui-panel-status-loading")).not.toBeNull();
    expect(host.querySelector(".excalidraw")).toBeNull();
  });

  it("explains a failed conversion and continues with an empty drawing", async () => {
    mockParseMermaid.mockRejectedValue(new Error("Parse error on line 2"));
    await mount(
      <ExcalidrawApp
        snapshot=""
        mermaidSource="graph TD; A-->"
        requestId="r"
        theme="light"
      />,
    );
    const status = host.querySelector(".ui-panel-status-error");
    expect(status?.textContent).toContain("convert this diagram");
    expect(status?.textContent).toContain("Parse error on line 2");
    expect(status?.textContent).toContain("Mermaid source is unchanged");
    const action = status?.querySelector<HTMLButtonElement>("button");
    expect(action?.textContent).toBe("Continue with an empty drawing");
    await act(async () => action?.click());
    expect(host.querySelector(".ui-panel-status")).toBeNull();
  });

  it("offers a reload action when the drawing boundary catches an error", async () => {
    const consoleError = jest
      .spyOn(console, "error")
      .mockImplementation(() => {});
    try {
      mockExcalidrawThrows = true;
      await mount(<ExcalidrawApp snapshot="" requestId="r" theme="light" />);
      const status = host.querySelector(".ui-panel-status-error");
      expect(status?.textContent).toContain("Drawing panel failed to load");
      expect(status?.textContent).toContain("Excalidraw crashed");
      expect(status?.querySelector("button")?.textContent).toBe(
        "Reload drawing",
      );
    } finally {
      consoleError.mockRestore();
    }
  });

  it("Apply to note disables while applying so a double click sends once", async () => {
    await mount(<ExcalidrawApp snapshot="" requestId="r" theme="light" />);
    const apply = host.querySelector<HTMLButtonElement>(
      '[data-slot="actions"] .ui-button-primary',
    )!;
    await act(async () => {
      apply.click();
      apply.click();
    });
    const saves = posted.filter(
      (m) => m.type === MessageType.EXCALIDRAW_PANEL_SAVE,
    );
    expect(saves).toHaveLength(1);
  });
});

describe("SpreadsheetApp", () => {
  const props = {
    csv: "a,b",
    meta: null,
    requestId: "r",
    wasmUri: "",
    theme: "light",
  };

  it("renders one PanelShell with help, Cancel and Apply last", async () => {
    mockModel = {};
    await mount(
      <SpreadsheetApp {...props} title={"Spreadsheet \u2014 data.csv"} />,
    );
    expect(host.querySelectorAll(".ui-panel-shell")).toHaveLength(1);
    expect(host.querySelector(".ui-panel-shell-name")?.textContent).toBe(
      "Spreadsheet",
    );
    expect(host.querySelector(".ui-panel-shell-file")?.textContent).toBe(
      "data.csv",
    );
    expect(
      host
        .querySelector('[data-slot="help"] button')
        ?.getAttribute("aria-label"),
    ).toBe("Formula reference");
    expect(actionLabels()).toEqual(["Cancel", "Apply to note"]);
    expect(host.querySelector(".ui-panel-status")).toBeNull();
    expect(host.querySelector(".sheet-btn")).toBeNull();
  });

  it("standalone files get only Save", async () => {
    mockModel = {};
    await mount(<SpreadsheetApp {...props} standalone />);
    expect(actionLabels()).toEqual(["Save"]);
  });

  it("shows a loading status and a disabled primary action until the model loads", async () => {
    await mount(<SpreadsheetApp {...props} />);
    expect(
      host.querySelector(".ui-panel-status-loading")?.textContent,
    ).toContain("Loading spreadsheet engine");
    const primary = host.querySelector<HTMLButtonElement>(
      '[data-slot="actions"] .ui-button-primary',
    );
    expect(primary?.disabled).toBe(true);
    expect(primary?.title).toContain("still loading");
  });

  it("shows the shared-chrome error state with Retry when the file failed to open", async () => {
    await mount(<SpreadsheetApp {...props} loadError="EACCES denied" />);
    const error = host.querySelector(".ui-inline-error");
    expect(error?.textContent).toContain(
      "This spreadsheet could not be opened",
    );
    expect(error?.textContent).toContain("EACCES denied");
    const retry = error?.querySelector<HTMLButtonElement>("button");
    expect(retry?.textContent).toBe("Retry");
    posted.length = 0;
    await act(async () => retry?.click());
    expect(posted).toContainEqual({
      type: MessageType.SPREADSHEET_PANEL_RETRY,
    });
  });

  it("shows InlineError with Retry when the engine fails to load", async () => {
    mockModelError = "WASM failed";
    await mount(<SpreadsheetApp {...props} />);
    const error = host.querySelector(".ui-inline-error");
    expect(error?.textContent).toContain("spreadsheet engine could not load");
    expect(error?.textContent).toContain("WASM failed");
    const retry = error?.querySelector<HTMLButtonElement>("button");
    expect(retry?.textContent).toBe("Retry");
    await act(async () => retry?.click());
    expect(mockRetry).toHaveBeenCalledTimes(1);
    expect(
      host
        .querySelector('[data-slot="actions"] .ui-button-primary')
        ?.getAttribute("title"),
    ).toContain("could not load");
  });

  it("standalone file mode reports edits for VS Code dirty state", async () => {
    jest.useFakeTimers();
    try {
      mockModel = {};
      await mount(<SpreadsheetApp {...props} standalone />);
      posted.length = 0;
      mockCsv = "changed";
      document.dispatchEvent(new Event("pointerup"));
      await act(async () => {
        jest.advanceTimersByTime(200);
      });
      expect(posted).toContainEqual(
        expect.objectContaining({
          type: MessageType.SPREADSHEET_DOCUMENT_CHANGED,
          csv: "changed",
          format: "csv",
        }),
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it("standalone Ctrl+S sends Save with the current snapshot", async () => {
    mockModel = {};
    await mount(<SpreadsheetApp {...props} standalone />);
    posted.length = 0;
    mockCsv = "typed";
    const key = new KeyboardEvent("keydown", {
      key: "s",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(key);
    expect(key.defaultPrevented).toBe(true);
    expect(posted).toContainEqual(
      expect.objectContaining({
        type: MessageType.SPREADSHEET_PANEL_SAVE,
        requestId: "r",
        csv: "typed",
      }),
    );
  });

  it("opens the formula reference from the help slot", async () => {
    mockModel = {};
    await mount(<SpreadsheetApp {...props} />);
    const help = host.querySelector<HTMLButtonElement>(
      '[data-slot="help"] button',
    );
    await act(async () => help?.click());
    const dialog = host.querySelector("dialog.ui-dialog");
    expect(dialog).not.toBeNull();
    expect(dialog?.querySelector(".ui-dialog-title")?.textContent).toBe(
      "Formula reference",
    );
    expect(host.querySelector(".sheet-help-overlay")).toBeNull();
  });

  it("uses no emoji in its chrome", async () => {
    mockModel = {};
    await mount(<SpreadsheetApp {...props} />);
    const help = host.querySelector<HTMLButtonElement>(
      '[data-slot="help"] button',
    );
    await act(async () => help?.click());
    expect(host.textContent ?? "").not.toMatch(/\p{Extended_Pictographic}/u);
  });
});
