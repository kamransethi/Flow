/**
 * Workspace diagram queries (spec 166): every broken Mermaid chart and
 * Excalidraw drawing used by an indexed doc, and one drawing read back for an
 * agent. Reads the files on disk, so lines are file lines and edits made
 * after indexing count; results are cached per file version.
 */

import * as fs from "fs";
import * as path from "path";
import type { GraphSnapshot } from "../types";
import { findFencedBlocks } from "../../../shared/markdownCode";
import { resolveInsideWorkspace } from "../writeTools";
import { parseOfkFenceInfo } from "../../../shared/ofkFenceInfo";
import {
  diagramFormatForFilePath,
  resolveDiagramFormat,
} from "../../../shared/diagramFormats";
import { renderDiagramWithCli } from "../diagramCli";
import type { OfkEngine } from "../ofkEngine";
import { checkOfk, ofkFenceIssues, ofkSvg, summarizeOfk } from "../ofkDiagrams";
import {
  checkExcalidraw,
  drawingSvg,
  mermaidFenceIssues,
  summarizeDrawing,
  type DiagramRule,
  type MermaidParser,
} from "../diagrams";

export interface DiagramIssue {
  path: string;
  line: number | null;
  diagram: "mermaid" | "excalidraw" | "ofk";
  source: "fence" | "file";
  rule: DiagramRule;
  message: string;
  /** OFK engine code and fix hint. */
  code?: string;
  hint?: string;
  linkedFrom?: Array<{ path: string; line: number }>;
}

type FileIssues = Array<Omit<DiagramIssue, "path" | "linkedFrom">>;

/** Results depend on whether the OFK engine took part, so the key says so. */
const cacheKey = (abs: string, ofk: OfkEngine | null) =>
  ofk ? `${abs}\0ofk` : abs;

const cache = new Map<
  string,
  { mtimeMs: number; size: number; issues: FileIssues }
>();

async function cachedIssues(
  abs: string,
  ofk: OfkEngine | null,
  check: (content: string) => Promise<FileIssues>,
): Promise<FileIssues | null> {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(abs);
  } catch {
    return null;
  }
  const hit = cache.get(cacheKey(abs, ofk));
  if (hit && hit.mtimeMs === stat.mtimeMs && hit.size === stat.size) {
    return hit.issues;
  }
  const issues = await check(fs.readFileSync(abs, "utf8"));
  cache.set(cacheKey(abs, ofk), {
    mtimeMs: stat.mtimeMs,
    size: stat.size,
    issues,
  });
  return issues;
}

/** Drawing JSON issues placed at file lines: `startLine` is the JSON's first line. */
function drawingIssues(
  json: string,
  startLine: number,
  source: "fence" | "file",
): FileIssues {
  return checkExcalidraw(json).issues.map((i) => ({
    line: startLine + (i.line ?? 1) - 1,
    diagram: "excalidraw",
    source,
    rule: i.rule,
    message: i.message,
  }));
}

function ofkIssues(
  problems: Array<{
    line: number;
    rule: DiagramRule;
    message: string;
    code?: string;
    hint?: string;
  }>,
  source: "fence" | "file",
): FileIssues {
  return problems.map((i) => ({
    line: i.line,
    diagram: "ofk",
    source,
    rule: i.rule,
    message: i.message,
    ...(i.code ? { code: i.code } : {}),
    ...(i.hint ? { hint: i.hint } : {}),
  }));
}

async function docIssues(
  content: string,
  parser: MermaidParser,
  ofk: OfkEngine | null,
): Promise<FileIssues> {
  const mermaid: FileIssues = (await mermaidFenceIssues(content, parser)).map(
    (i) => ({
      line: i.line,
      diagram: "mermaid",
      source: "fence",
      rule: i.rule,
      message: i.message,
    }),
  );
  const drawings = findFencedBlocks(content)
    .filter((b) => b.lang === "drawing")
    .flatMap((b) => drawingIssues(b.body, b.bodyStartLine + 1, "fence"));
  const ofkFences = ofk
    ? ofkIssues(await ofkFenceIssues(content, ofk), "fence")
    : [];
  return [...mermaid, ...drawings, ...ofkFences];
}

/** Workspace-relative path of an `.excalidraw` or `.ofk` link target, or null. */
function linkedDrawing(
  root: string,
  docPath: string,
  rawTarget: string,
): string | null {
  const target = rawTarget.replace(/^<|>$/g, "").split(/[#?]/)[0].trim();
  if (!/\.(excalidraw|ofk)$/i.test(target)) return null;
  let decoded = target;
  try {
    decoded = decodeURIComponent(target);
  } catch {
    // keep the raw text
  }
  for (const candidate of [
    path.join(path.dirname(docPath), decoded),
    decoded,
  ]) {
    try {
      const abs = resolveInsideWorkspace(root, candidate);
      if (fs.existsSync(abs))
        return path.relative(root, abs).split(path.sep).join("/");
    } catch {
      // outside the workspace: not ours to read
    }
  }
  return null;
}

/** flow_find_issues kind "diagrams". */
export async function findDiagramIssues(
  graph: GraphSnapshot,
  root: string,
  parser: MermaidParser,
  limit?: number,
  ofk: OfkEngine | null = null,
): Promise<{ total: number; results: DiagramIssue[] }> {
  const results: DiagramIssue[] = [];
  const linked = new Map<string, Array<{ path: string; line: number }>>();
  for (const docPath of Object.keys(graph.documents).sort()) {
    const issues = await cachedIssues(path.join(root, docPath), ofk, (c) =>
      docIssues(c, parser, ofk),
    );
    for (const issue of issues ?? []) results.push({ path: docPath, ...issue });
    for (const link of graph.documents[docPath].outgoing) {
      const rel = linkedDrawing(root, docPath, link.rawTarget ?? link.target);
      if (!rel) continue;
      linked.set(rel, [
        ...(linked.get(rel) ?? []),
        { path: docPath, line: link.line },
      ]);
    }
  }
  for (const [rel, linkedFrom] of linked) {
    const isOfk = /\.ofk$/i.test(rel);
    if (isOfk && !ofk) continue;
    const issues = await cachedIssues(path.join(root, rel), ofk, async (c) => {
      if (!isOfk) return drawingIssues(c, 1, "file");
      const check = await checkOfk(c, ofk as OfkEngine);
      return ofkIssues(
        check.issues
          .filter((i) => i.severity !== "warning")
          .map((i) => ({ ...i, line: i.line ?? 1 })),
        "file",
      );
    });
    for (const issue of issues ?? [])
      results.push({ path: rel, ...issue, linkedFrom });
  }
  results.sort(
    (a, b) => a.path.localeCompare(b.path) || (a.line ?? 0) - (b.line ?? 0),
  );
  const max = limit && limit > 0 ? Math.floor(limit) : results.length;
  return { total: results.length, results: results.slice(0, max) };
}

const MARKDOWN = /\.(md|markdown)$/i;

/** One OFK source read back as a summary or an SVG. */
async function getOfk(
  rel: string,
  source: string,
  index: number | null,
  view: string | null,
  format: string,
  ofk: OfkEngine | null,
): Promise<unknown> {
  if (!ofk) throw new Error("OFK checks not available in this build");
  return format === "svg"
    ? { path: rel, index, ...(await ofkSvg(source, ofk, view)) }
    : { path: rel, index, ...(await summarizeOfk(source, ofk, view)) };
}

/**
 * flow_get_diagram: any registry diagram file or the nth matching fence of a
 * Markdown doc. Summary returns source/shape data; svg renders through the
 * registered host adapter or CLI.
 */
export async function getDiagram(
  root: string,
  input: unknown,
  ofk: OfkEngine | null = null,
): Promise<unknown> {
  const body = (input ?? {}) as Record<string, unknown>;
  const rel = String(body.path ?? "").trim();
  const outFormat = body.format === undefined ? "summary" : String(body.format);
  if (outFormat !== "summary" && outFormat !== "svg") {
    throw new Error(`Unknown format "${outFormat}". Use "summary" or "svg".`);
  }
  const view = typeof body.view === "string" && body.view ? body.view : null;
  let abs: string;
  try {
    abs = resolveInsideWorkspace(root, rel);
  } catch {
    throw new Error(`${rel} is outside the workspace.`);
  }
  const pathRow = diagramFormatForFilePath(abs);
  const kind =
    body.kind === undefined ? (pathRow?.id ?? "excalidraw") : String(body.kind);
  const row = resolveDiagramFormat(kind);
  if (!row) {
    throw new Error(`Unknown kind "${kind}". Use a registered diagram format.`);
  }
  const accepted = new Set(
    [row.fence, ...row.aliases]
      .filter((v): v is string => Boolean(v))
      .map((v) => v.toLowerCase()),
  );
  if (!MARKDOWN.test(abs) && pathRow?.id !== row.id) {
    throw new Error(
      `${rel}: only registered diagram files or Markdown fences are supported.`,
    );
  }
  let source: string;
  let index: number | null = null;
  if (MARKDOWN.test(abs)) {
    index = Math.max(1, Math.floor(Number(body.index) || 1));
    const fences = findFencedBlocks(fs.readFileSync(abs, "utf8")).filter((b) =>
      accepted.has(b.lang.toLowerCase()),
    );
    if (index > fences.length) {
      throw new Error(
        `${rel} has ${fences.length} ${row.fence ?? row.id} block(s); index ${index} does not exist.`,
      );
    }
    const fence = fences[index - 1];
    if (row.id === "ofk") {
      const fenceView = parseOfkFenceInfo(fence.info)?.view ?? null;
      return getOfk(rel, fence.body, index, view ?? fenceView, outFormat, ofk);
    }
    source = fence.body;
  } else {
    source = fs.readFileSync(abs, "utf8");
  }
  if (row.id === "ofk") {
    return getOfk(rel, source, index, view, outFormat, ofk);
  }
  if (row.id === "excalidraw") {
    return outFormat === "svg"
      ? { path: rel, index, ...drawingSvg(source) }
      : { path: rel, index, ...summarizeDrawing(source) };
  }
  if (outFormat === "summary") {
    return {
      path: rel,
      index,
      kind: row.id,
      source: source.length > 20000 ? `${source.slice(0, 20000)}\n…` : source,
    };
  }
  if (row.cli) {
    const rendered = await renderDiagramWithCli(
      row.id,
      source,
      `get-${row.id}-${Date.now()}`,
    );
    if (!rendered.ok) {
      throw new Error(`${rendered.error.message}: ${rendered.error.reason}`);
    }
    if (rendered.outputFormat !== "svg") {
      throw new Error(`${row.id} did not produce SVG output.`);
    }
    return {
      path: rel,
      index,
      kind: row.id,
      svg: rendered.output.toString("utf8"),
    };
  }
  throw new Error(`${row.label} has no static SVG renderer in this build.`);
}
