/**
 * Diagram checks for agents (spec 166): Mermaid charts and Excalidraw
 * drawings, shared by the MCP server and the Language Model tools. Pure apart
 * from `loadMermaidParser`, which loads the separately built Mermaid bundle
 * (ADR 0020) the first time a chart is checked. vscode-free.
 */

import * as fs from "fs";
import { createRequire } from "module";
import * as path from "path";
import { findFencedBlocks } from "../../shared/markdownCode";
import { renderExcalidrawSvg } from "../../shared/excalidrawSvgFallback";
import { OFK_UNAVAILABLE, type OfkEngine } from "./ofkEngine";
import { checkOfk } from "./ofkDiagrams";
import type { CliDiagramFormatId } from "../../shared/diagramRegistry.generated";

export interface MermaidParser {
  /** Resolves with the diagram type; rejects with mermaid's error. */
  parse(source: string): Promise<{ diagramType: string }>;
}

export const DIAGRAM_KINDS = ["mermaid", "excalidraw", "ofk"] as const;
export type DiagramKind = (typeof DIAGRAM_KINDS)[number] | CliDiagramFormatId;

export type DiagramRule =
  | "mermaid-parse"
  | "mermaid-unknown-type"
  | "excalidraw-json"
  | "excalidraw-elements"
  | "excalidraw-binding"
  | "excalidraw-container"
  | "excalidraw-image-file"
  | "ofk"
  | "cli-diagram";

export interface DiagramProblem {
  /** 1-based; within the chart, or null when the problem has no line. */
  line: number | null;
  rule: DiagramRule;
  message: string;
  /** OFK engine code (e.g. "W101") and fix hint. */
  code?: string;
  hint?: string;
  severity?: "error" | "warning";
}

export interface DiagramCheck {
  kind: DiagramKind;
  valid: boolean;
  /** Mermaid's diagram type; null for drawings and failed charts. */
  diagramType: string | null;
  issues: DiagramProblem[];
}

/** File name of the side bundle next to the MCP server's `index.js`. */
export const MERMAID_PARSER_BUNDLE = "mermaid-parse.js";

/**
 * A parser backed by `<bundleDir>/mermaid-parse.js`, loaded on first use with
 * Node's own `require` (so neither esbuild nor Jest pulls Mermaid in).
 */
export function loadMermaidParser(bundleDir: string): MermaidParser {
  let loaded: MermaidParser | null = null;
  return {
    async parse(source) {
      if (!loaded) {
        const file = path.join(bundleDir, MERMAID_PARSER_BUNDLE);
        if (!fs.existsSync(file)) {
          throw new Error(
            `Mermaid checker not available in this build (${MERMAID_PARSER_BUNDLE} missing).`,
          );
        }
        loaded = createRequire(__filename)(file) as MermaidParser;
      }
      return loaded.parse(source);
    },
  };
}

const MESSAGE_LINES = 4;

function mermaidProblem(err: unknown): DiagramProblem {
  const text = err instanceof Error ? err.message : String(err);
  const message = text.split("\n").slice(0, MESSAGE_LINES).join("\n").trim();
  if (/No diagram type detected/i.test(text)) {
    return { line: 1, rule: "mermaid-unknown-type", message };
  }
  const m = /\bline (\d+)/i.exec(text);
  return { line: m ? Number(m[1]) : null, rule: "mermaid-parse", message };
}

export async function checkMermaid(
  source: string,
  parser: MermaidParser,
): Promise<DiagramCheck> {
  try {
    const { diagramType } = await parser.parse(source);
    return { kind: "mermaid", valid: true, diagramType, issues: [] };
  } catch (err) {
    if (err instanceof Error && /not available in this build/.test(err.message))
      throw err;
    return {
      kind: "mermaid",
      valid: false,
      diagramType: null,
      issues: [mermaidProblem(err)],
    };
  }
}

interface SceneElement {
  id?: unknown;
  type?: unknown;
  isDeleted?: unknown;
  containerId?: unknown;
  fileId?: unknown;
  startBinding?: { elementId?: unknown } | null;
  endBinding?: { elementId?: unknown } | null;
}

/** Line of a `JSON.parse` error: Node's "(line N" when given, else from the offset. */
function jsonErrorLine(source: string, message: string): number | null {
  const line = /\(line (\d+)/.exec(message);
  if (line) return Number(line[1]);
  const pos = /position (\d+)/.exec(message);
  return pos ? source.slice(0, Number(pos[1])).split("\n").length : null;
}

/** Parsed Excalidraw scene, or the problem that stops it being one. */
export function parseScene(
  source: string,
):
  | { scene: { elements: SceneElement[]; files: Record<string, unknown> } }
  | { problem: DiagramProblem } {
  let data: unknown;
  try {
    data = JSON.parse(source);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      problem: {
        line: jsonErrorLine(source, message),
        rule: "excalidraw-json",
        message: `Not valid JSON: ${message}`,
      },
    };
  }
  const elements = (data as { elements?: unknown } | null)?.elements;
  if (!data || typeof data !== "object" || !Array.isArray(elements)) {
    return {
      problem: {
        line: null,
        rule: "excalidraw-elements",
        message: 'The drawing has no "elements" array.',
      },
    };
  }
  const files = (data as { files?: unknown }).files;
  return {
    scene: {
      elements: elements.filter(
        (e): e is SceneElement => !!e && typeof e === "object",
      ),
      files:
        files && typeof files === "object"
          ? (files as Record<string, unknown>)
          : {},
    },
  };
}

export function checkExcalidraw(source: string): DiagramCheck {
  const parsed = parseScene(source);
  const result = (issues: DiagramProblem[]): DiagramCheck => ({
    kind: "excalidraw",
    valid: issues.length === 0,
    diagramType: null,
    issues,
  });
  if ("problem" in parsed) return result([parsed.problem]);
  const live = parsed.scene.elements.filter((e) => e.isDeleted !== true);
  const ids = new Set(live.map((e) => e.id));
  const issues: DiagramProblem[] = [];
  const add = (rule: DiagramRule, message: string) =>
    issues.push({ line: null, rule, message });
  for (const el of live) {
    for (const end of [el.startBinding, el.endBinding]) {
      if (end?.elementId !== undefined && !ids.has(end.elementId)) {
        add(
          "excalidraw-binding",
          `Arrow ${String(el.id)} is bound to missing element ${String(end.elementId)}.`,
        );
      }
    }
    if (typeof el.containerId === "string" && !ids.has(el.containerId)) {
      add(
        "excalidraw-container",
        `Text ${String(el.id)} sits in missing container ${el.containerId}.`,
      );
    }
    if (
      el.type === "image" &&
      typeof el.fileId === "string" &&
      !(el.fileId in parsed.scene.files)
    ) {
      add(
        "excalidraw-image-file",
        `Image ${String(el.id)} refers to file ${el.fileId}, which the drawing does not contain.`,
      );
    }
  }
  return result(issues);
}

export async function checkDiagram(
  kind: string,
  source: string,
  parser: MermaidParser,
  ofk?: OfkEngine | null,
): Promise<DiagramCheck> {
  if (kind === "mermaid") return checkMermaid(source, parser);
  if (kind === "excalidraw") return checkExcalidraw(source);
  if (kind === "ofk") {
    if (!ofk) throw new Error(OFK_UNAVAILABLE);
    return checkOfk(source, ofk);
  }
  throw new Error(
    `Unknown diagram kind "${kind}". Use one of: ${DIAGRAM_KINDS.join(", ")}.`,
  );
}

export interface FenceProblem extends DiagramProblem {
  /** 1-based file line of the error (clamped to the fence's body). */
  line: number;
  /** 1-based file line of the opening fence. */
  fenceLine: number;
}

/** Every `mermaid` fence in `content` that fails to parse, at file lines. */
export async function mermaidFenceIssues(
  content: string,
  parser: MermaidParser,
): Promise<FenceProblem[]> {
  const out: FenceProblem[] = [];
  for (const block of findFencedBlocks(content)) {
    if (block.lang !== "mermaid") continue;
    const check = await checkMermaid(block.body, parser);
    if (check.valid) continue;
    const bodyLines = Math.max(1, block.body.split("\n").length);
    for (const issue of check.issues) {
      const chartLine = Math.min(Math.max(issue.line ?? 1, 1), bodyLines);
      out.push({
        ...issue,
        line: block.bodyStartLine + chartLine,
        fenceLine: block.openLine + 1,
      });
    }
  }
  return out;
}

// ── Reading a drawing (spec 166 US4) ───────────────────────────────────────

const SHAPE_TYPES = new Set([
  "rectangle",
  "diamond",
  "ellipse",
  "frame",
  "image",
]);
const CONNECTOR_TYPES = new Set(["arrow", "line"]);

export interface DrawingSummary {
  shapes: Array<{ id: string; type: string; label: string }>;
  connections: Array<{ from: string | null; to: string | null; label: string }>;
  text: string[];
  counts: {
    elements: number;
    shapes: number;
    arrows: number;
    text: number;
    images: number;
  };
}

function sceneOrThrow(source: string) {
  const parsed = parseScene(source);
  if ("problem" in parsed) throw new Error(parsed.problem.message);
  return parsed.scene;
}

/** Shapes with their labels, connections between them and free text. */
export function summarizeDrawing(source: string): DrawingSummary {
  const live = sceneOrThrow(source).elements.filter(
    (e) => e.isDeleted !== true,
  ) as Array<SceneElement & { text?: unknown }>;
  const labels = new Map<unknown, string>();
  for (const el of live) {
    if (el.type === "text" && el.containerId !== undefined) {
      labels.set(el.containerId, String(el.text ?? ""));
    }
  }
  const shapes = live
    .filter((e) => SHAPE_TYPES.has(String(e.type)))
    .map((e) => ({
      id: String(e.id),
      type: String(e.type),
      label: labels.get(e.id) ?? "",
    }));
  const nameOf = (id: unknown): string | null =>
    id === undefined || id === null ? null : labels.get(id) || String(id);
  const connectors = live.filter((e) => CONNECTOR_TYPES.has(String(e.type)));
  const freeText = live.filter(
    (e) => e.type === "text" && (e.containerId ?? null) === null,
  );
  return {
    shapes,
    connections: connectors.map((e) => ({
      from: nameOf(e.startBinding?.elementId),
      to: nameOf(e.endBinding?.elementId),
      label: labels.get(e.id) ?? "",
    })),
    text: freeText.map((e) => String(e.text ?? "")),
    counts: {
      elements: live.length,
      shapes: shapes.length,
      arrows: connectors.length,
      text: freeText.length,
      images: live.filter((e) => e.type === "image").length,
    },
  };
}

/** The drawing's saved full-fidelity preview, else the DOM-free fallback. */
export function drawingSvg(source: string): {
  svg: string;
  source: "preview" | "fallback";
} {
  const scene = sceneOrThrow(source);
  const preview = (JSON.parse(source) as { __svgPreview?: unknown })
    .__svgPreview;
  if (typeof preview === "string" && preview.trim().startsWith("<svg")) {
    return { svg: preview, source: "preview" };
  }
  const svg = renderExcalidrawSvg({ elements: scene.elements });
  if (!svg) throw new Error("The drawing has nothing to draw.");
  return { svg, source: "fallback" };
}
