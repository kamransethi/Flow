/**
 * ADR 0042 enforcement: every panel header declares its measured-overflow
 * items, and Wave 1 surfaces carry no local breakpoint patches that hide, wrap
 * or shrink header controls (the shared PanelShell overflow contract owns it).
 */
import * as fs from "fs";
import * as path from "path";

const ROOT = path.resolve(__dirname, "../../..");
const SRC = path.join(ROOT, "src/webview");

const WAVE_2_ALLOWLIST = new Set([
  // Wave 2 owns the Flow Sheets toolbar (spec 249 out of scope).
  "spreadsheet-panel/SheetApp.tsx",
]);

function walk(dir: string, exts: string[]): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, exts));
    else if (exts.some((e) => entry.name.endsWith(e))) out.push(full);
  }
  return out;
}

const rel = (file: string) =>
  path.relative(SRC, file).split(path.sep).join("/");

describe("panel overflow architecture (ADR 0042)", () => {
  it("every PanelShell consumer declares overflow items", () => {
    const consumers = walk(SRC, [".ts", ".tsx"]).filter((file) => {
      const source = fs.readFileSync(file, "utf8");
      if (
        file.endsWith("components/PanelShell.tsx") ||
        file.endsWith("core/uiDomPanels.ts")
      ) {
        return false;
      }
      return /createPanelShell\s*\(|<PanelShell\b/.test(source);
    });
    expect(consumers.length).toBeGreaterThan(5);
    const missing = consumers
      .filter((file) => !WAVE_2_ALLOWLIST.has(rel(file)))
      .filter((file) => {
        const source = fs.readFileSync(file, "utf8");
        return !/\bitems\s*[=:]/.test(source);
      })
      .map(rel);
    expect(missing).toEqual([]);
  });

  it("truncates a non-duplicate decorative filename before dropping it", () => {
    const css = fs
      .readFileSync(path.join(SRC, "shared/ui/panel.css"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "");
    const fileRule =
      css.match(/\.ui-panel-shell-file\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(fileRule).toMatch(/max-width:\s*24ch/);
    expect(fileRule).toMatch(/overflow:\s*hidden/);
    expect(fileRule).toMatch(/text-overflow:\s*ellipsis/);
  });

  it("Wave 1 surface CSS has no local header breakpoint patches", () => {
    const surfaceCss = [
      "pdf-panel/pdf-panel.css",
      "office-panel/office-panel.css",
      "office-panel/office-presentation.css",
      "html-outline-panel/html-outline-panel.css",
      "graph-panel/graph.components.css",
      "diagram-viewer-panel/diagram-viewer.css",
      "cli-diagram-panel/cli-diagram-panel.css",
      "bpmn-panel/bpmn-panel.css",
      "dmn-panel/dmn-panel.css",
      "form-panel/form-panel.css",
      "excalidraw-panel/excalidraw-panel.css",
      "extensions/ofk.css",
      "extensions/cliDiagram.css",
    ];
    const headerSelector =
      /\.ui-panel-shell-(?:header|title|name|file|leading|primary|zoom|fit|export|help|overflow|actions)\b/;
    const problems: string[] = [];
    for (const relPath of surfaceCss) {
      const full = path.join(SRC, relPath);
      if (!fs.existsSync(full)) continue;
      const css = fs
        .readFileSync(full, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "");
      // Find every @media / @container block (balanced braces).
      const re = /@(?:media|container)[^{]*\{/g;
      while (re.exec(css)) {
        let depth = 1;
        let i = re.lastIndex;
        while (i < css.length && depth > 0) {
          if (css[i] === "{") depth++;
          else if (css[i] === "}") depth--;
          i++;
        }
        const block = css.slice(re.lastIndex, i - 1);
        if (headerSelector.test(block)) {
          problems.push(`${relPath}: breakpoint patches header controls`);
        }
      }
      // No surface-local flex-wrap on the shared header or its rigid slots.
      const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
      let r: RegExpExecArray | null;
      while ((r = ruleRe.exec(css))) {
        const selector = r[1];
        const body = r[2];
        if (
          headerSelector.test(selector) &&
          /(?:flex-wrap\s*:\s*wrap|display\s*:\s*none|overflow\s*:\s*hidden)/.test(
            body,
          )
        ) {
          problems.push(
            `${relPath}: surface-local patch "${selector.trim().split("\n").pop()}"`,
          );
        }
      }
    }
    expect(problems).toEqual([]);
  });
});
