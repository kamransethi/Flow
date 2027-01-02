/**
 * Whole-surface guardrail: every webview bundle is classified as covered by
 * the shared Flow status bar/theme control or explicitly excluded. A new
 * webview entry fails here until its surface is wired to the shared component
 * (and its host handles the shared chrome bridge), so a change can't land on
 * only one surface.
 */
import * as fs from "fs";
import * as path from "path";

const ROOT = path.resolve(__dirname, "../../..");

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

interface Surface {
  out: string;
  entry: string;
  renderer: string;
  marker: string;
  host: string;
}

/** Document/panel surfaces that must use the shared Flow status bar. */
const COVERED: readonly Surface[] = [
  {
    out: "webview",
    entry: "src/webview/editor.ts",
    renderer: "src/webview/chrome/editorStatusbar.ts",
    marker: "createFlowStatusbar",
    host: "src/editor/handlers/flowChromeHandler.ts",
  },
  {
    out: "office-panel",
    entry: "src/webview/office-panel/index.ts",
    renderer: "src/webview/office-panel/officeChrome.ts",
    marker: "createPanelShell",
    host: "src/editor/office/officeCustomEditor.ts",
  },
  {
    out: "pdf-panel",
    entry: "src/webview/pdf-panel/index.ts",
    renderer: "src/webview/pdf-panel/pdfViewerApp.ts",
    marker: "createPanelShell",
    host: "src/editor/pdf/pdfCustomEditor.ts",
  },
  {
    out: "spreadsheet-panel",
    entry: "src/webview/spreadsheet-panel/index.tsx",
    renderer: "src/webview/spreadsheet-panel/SpreadsheetApp.tsx",
    marker: "<PanelShell",
    host: "src/editor/xlsx/xlsxCustomEditor.ts",
  },
  {
    out: "sheet-panel",
    entry: "src/webview/spreadsheet-panel/sheet.tsx",
    renderer: "src/webview/spreadsheet-panel/SheetApp.tsx",
    marker: "<PanelShell",
    host: "src/editor/sheetPanel.ts",
  },
  {
    out: "drawing-panel",
    entry: "src/webview/excalidraw-panel/index.tsx",
    renderer: "src/webview/excalidraw-panel/ExcalidrawApp.tsx",
    marker: "<PanelShell",
    host: "src/editor/diagramCustomEditors.ts",
  },
  {
    out: "bpmn-panel",
    entry: "src/webview/core/modelerPanel.ts",
    renderer: "src/webview/components/ModelerPanel.tsx",
    marker: "<PanelShell",
    host: "src/editor/modelerPanel.ts",
  },
  {
    out: "dmn-panel",
    entry: "src/webview/core/modelerPanel.ts",
    renderer: "src/webview/components/ModelerPanel.tsx",
    marker: "<PanelShell",
    host: "src/editor/modelerPanel.ts",
  },
  {
    out: "form-panel",
    entry: "src/webview/core/modelerPanel.ts",
    renderer: "src/webview/components/ModelerPanel.tsx",
    marker: "<PanelShell",
    host: "src/editor/modelerPanel.ts",
  },
  {
    out: "html-outline-panel",
    entry: "src/webview/html-outline-panel/index.tsx",
    renderer: "src/webview/html-outline-panel/HtmlOutlineApp.tsx",
    marker: "<PanelShell",
    host: "src/editor/htmlOutlineEditor.ts",
  },
  {
    out: "diagram-viewer",
    entry: "src/webview/diagram-viewer-panel/index.ts",
    renderer: "src/webview/text-diagram-workbench/mountTextDiagramWorkbench.ts",
    marker: "createPanelShell",
    host: "src/editor/diagramViewerPanel.ts",
  },
  {
    out: "graph",
    entry: "src/webview/graph-panel/graphWebview.ts",
    renderer: "src/webview/graph-panel/graphWebview.ts",
    marker: "createPanelShell",
    host: "src/features/flow/graphPanel.ts",
  },
  {
    out: "ofk-file-editor",
    entry: "src/webview/features/ofkFileEditor.ts",
    renderer: "src/webview/text-diagram-workbench/mountTextDiagramWorkbench.ts",
    marker: "createPanelShell",
    host: "src/editor/ofkFileEditor.ts",
  },
  {
    out: "cli-diagram-panel",
    entry: "src/webview/cli-diagram-panel/index.ts",
    renderer: "src/webview/text-diagram-workbench/mountTextDiagramWorkbench.ts",
    marker: "createPanelShell",
    host: "src/editor/diagramCliFileEditor.ts",
  },
];

/** Surfaces deliberately outside the shared status bar. */
const EXCLUDED = new Map<string, string>([
  ["settings", "Settings has its own page chrome and Appearance controls."],
  [
    "skills-panel",
    "Skills Library is a full-page browser without a status bar.",
  ],
  ["home-panel", "Flow Home is a narrow sidebar with its own footer."],
  [
    "graph-engine",
    "Lazy 2D canvas engine chunk loaded on demand by the covered graph shell; it has no chrome of its own.",
  ],
]);

function buildEntries(): string[] {
  const source = read("scripts/build-webview.js");
  const block =
    /const buildOptions = \{[\s\S]*?entryPoints: \[([\s\S]*?)\],/.exec(source);
  if (!block) throw new Error("build-webview.js entryPoints not found");
  return [...block[1].matchAll(/\bout:\s*'([^']+)'/g)].map((m) => m[1]);
}

describe("webview surface chrome parity", () => {
  it("classifies every build entry as covered or explicitly excluded", () => {
    const entries = buildEntries();
    const covered = new Set(COVERED.map((s) => s.out));
    for (const entry of entries) {
      if (!covered.has(entry) && !EXCLUDED.has(entry)) {
        throw new Error(
          `New webview entry "${entry}" is unclassified: wire it to the shared Flow status bar/theme control and add it to COVERED in webviewSurfaceChrome.test.ts, or document why it is EXCLUDED.`,
        );
      }
    }
    for (const surface of COVERED) {
      expect(entries).toContain(surface.out);
    }
  });

  it("initializes live Flow theme/preset on every covered entry", () => {
    for (const surface of COVERED) {
      expect(read(surface.entry)).toContain("initFlowTheme");
    }
  });

  it("renders the shared Flow status bar on every covered surface", () => {
    for (const surface of COVERED) {
      expect(read(surface.renderer)).toContain(surface.marker);
    }
  });

  it("routes shared status-bar requests, theme settings and commands from every host surface", () => {
    for (const surface of COVERED) {
      const source = read(surface.host);
      const editorHandler =
        surface.host === "src/editor/handlers/flowChromeHandler.ts";
      if (editorHandler) {
        expect(source).toContain("FLOW_STATUS_REQUEST");
        expect(read("src/editor/handlers/index.ts")).toContain(
          "flowChromePlugin",
        );
      } else {
        expect(source).toMatch(
          /handleFlowChromeMessage|openFlowPanel|attachFlowPanel|attachDiagramFileDocumentSync/,
        );
        expect(source).not.toMatch(/\bchrome\s*:\s*false\b/);
      }
    }
  });

  it("keeps one shared statusbar component stylesheet and no duplicate local footers", () => {
    const css = read("src/webview/shared/ui/flow-statusbar.css");
    expect(css).toContain(".flow-statusbar");
    expect(css).toContain(".flow-status-item");
    expect(css).toContain(".flow-theme-picker");
    expect(read("src/webview/core/uiDomPanels.ts")).toContain(
      "createFlowStatusbar",
    );
    expect(read("src/webview/components/PanelShell.tsx")).toContain(
      "FlowStatusbar",
    );
    expect(read("src/webview/chrome/editorShell.css")).not.toContain(
      ".flow-statusbar {",
    );
    expect(read("src/webview/office-panel/office-panel.css")).not.toContain(
      ".office-statusbar {",
    );
  });
});
