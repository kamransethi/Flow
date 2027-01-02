import * as path from "path";
import { readFileSync } from "fs";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import { loadOfkEngine, type OfkEngine } from "../core/graph/ofkEngine";
import { logWarn } from "../core/logger";
import { renderDiagramWithCli } from "../services/diagramCli";
import { resolveDiagramFormat } from "../shared/diagramFormats";
import {
  createOfkHostAdapter,
  excalidrawHostAdapter,
} from "../core/graph/diagramAdapters";

export {
  __resetCliAvailabilityCacheForTest,
  checkCliAvailability,
  checkDiagramClis,
  renderMermaid,
} from "../services/diagramCli";

// Initialise once per extension lifecycle — wasm binary sits next to extension.js in dist/
let resvgReady: Promise<void> | null = null;
function ensureResvg(distDir: string = __dirname): Promise<void> {
  if (!resvgReady) {
    resvgReady = initWasm(readFileSync(path.join(distDir, "resvg.wasm")));
  }
  return resvgReady;
}

export async function renderExcalidraw(
  sourceCode: string,
  _nodeId: string,
): Promise<Buffer | null> {
  try {
    // Dynamic import — only runs server-side where jsdom is available
    const { exportToSvg } = await import("@excalidraw/excalidraw");
    await ensureResvg();
    const data = JSON.parse(sourceCode) as {
      elements?: unknown[];
      appState?: Record<string, unknown>;
      files?: Record<string, unknown> | null;
    };
    const svgEl = await exportToSvg({
      elements: (data.elements ?? []) as Parameters<
        typeof exportToSvg
      >[0]["elements"],
      appState: (data.appState ?? {}) as Parameters<
        typeof exportToSvg
      >[0]["appState"],
      files: (data.files ?? null) as Parameters<typeof exportToSvg>[0]["files"],
    });
    const svgStr = new XMLSerializer().serializeToString(svgEl);
    const resvg = new Resvg(svgStr);
    return Buffer.from(resvg.render().asPng());
  } catch {
    return null;
  }
}

const ofkEngines = new Map<string, OfkEngine>();

/** The bundled Inter TTFs: resvg draws no text without a font (spec 168, R5). */
const fontCache = new Map<string, Uint8Array[]>();
function interFonts(distDir: string): Uint8Array[] {
  let fonts = fontCache.get(distDir);
  if (!fonts) {
    const dir = path.join(distDir, "fonts");
    fonts = ["Inter-Regular.ttf", "Inter-SemiBold.ttf"].map(
      (f) => new Uint8Array(readFileSync(path.join(dir, f))),
    );
    fontCache.set(distDir, fonts);
  }
  return fonts;
}

/**
 * An OFK diagram (one view, light theme) as a PNG, in process: the engine side
 * bundle in `<distDir>/side-bundles` and resvg with Inter. `distDir` is the
 * extension's dist folder, where this bundle's own files sit. No CLI needed;
 * null when the engine is missing or the diagram has nothing to draw.
 */
export async function renderOfk(
  source: string,
  view: string | null,
  distDir: string = __dirname,
  options: { fonts?: boolean } = {},
): Promise<Buffer | null> {
  try {
    let engine = ofkEngines.get(distDir);
    if (!engine) {
      engine = loadOfkEngine(path.join(distDir, "side-bundles"));
      ofkEngines.set(distDir, engine);
    }
    const result = await engine.render(source, { view, theme: "light" });
    if (!result.svg) {
      const why =
        result.unavailable ?? result.problems[0]?.message ?? "nothing to draw";
      logWarn("ofk", `No PNG: ${why}`);
      return null;
    }
    await ensureResvg(distDir);
    const withFonts = options.fonts !== false;
    const resvg = new Resvg(result.svg, {
      background: "#ffffff",
      fitTo: { mode: "zoom", value: 2 },
      font: withFonts
        ? {
            fontBuffers: interFonts(distDir),
            defaultFontFamily: "Inter",
            loadSystemFonts: false,
          }
        : { loadSystemFonts: false },
    });
    return Buffer.from(resvg.render().asPng());
  } catch (err) {
    logWarn(
      "ofk",
      `PNG render failed: ${err instanceof Error ? err.message : String(err)}`,
    );
    return null;
  }
}

async function svgToPngBuffer(
  svg: string,
  distDir: string = __dirname,
): Promise<Buffer> {
  await ensureResvg(distDir);
  const resvg = new Resvg(svg, {
    background: "#ffffff",
    fitTo: { mode: "zoom", value: 2 },
  });
  return Buffer.from(resvg.render().asPng());
}

/**
 * Static PNG of one registry diagram for HTML/Word/PDF export (spec 276
 * FR-018). Reads engine kind and export capability from the registry; CLI rows
 * render through the CLI seam, adapter rows through their host twin.
 */
export async function renderDiagramStaticPng(
  formatId: string,
  source: string,
  nodeId: string,
  distDir: string = __dirname,
): Promise<Buffer | null> {
  const row = resolveDiagramFormat(formatId);
  if (!row || row.export.length === 0) return null;
  if (row.engine.kind === "cli" || (row.cli && !row.engine.adapter)) {
    const rendered = await renderDiagramWithCli(row.id, source, nodeId);
    if (!rendered.ok) return null;
    if (rendered.outputFormat === "png") return rendered.output;
    return svgToPngBuffer(rendered.output.toString("utf8"), distDir);
  }
  const adapter =
    row.engine.adapter === "excalidraw"
      ? excalidrawHostAdapter
      : row.engine.adapter === "ofk"
        ? createOfkHostAdapter(
            loadOfkEngine(path.join(distDir, "side-bundles")),
          )
        : undefined;
  if (!adapter) return null;
  const staticResult = await adapter.renderStatic(source, { theme: "light" });
  if (!staticResult.svg) return null;
  return svgToPngBuffer(staticResult.svg, distDir);
}
