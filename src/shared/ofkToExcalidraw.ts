/**
 * OpenFlowKit scene → Excalidraw JSON (spec 168, FR-022, R12). Pure and
 * DOM-free: the host maps one compiled page (nodes with absolute positions via
 * parent translations, connectors) into editable Excalidraw elements. Icons
 * come from the engine's exported SVG (`<symbol>` image data), which also
 * supplies node colours and routed connector paths. New drawings use
 * fontFamily 6 and roughness 0.
 */

interface Point {
  x: number;
  y: number;
}

export interface OfkSceneNode {
  id: string;
  kind: string;
  parentId: string | null;
  zIndex?: number;
  transform: { translation: Point };
  size: { width: number; height: number };
  content?: {
    label?: string;
    subLabel?: string;
    icon?: string;
    shape?: string;
  };
  appearance?: { shape?: string };
}

export interface OfkSceneConnector {
  id: string;
  source: { nodeId: string };
  target: { nodeId: string };
  labels?: { text: string }[];
  appearance?: { markerStart?: string; markerEnd?: string };
}

export interface OfkScenePage {
  id: string;
  nodes: OfkSceneNode[];
  connectors: OfkSceneConnector[];
}

export interface OfkSceneInput {
  document: { pages: OfkScenePage[] };
  pageId: string;
}

export interface OfkToExcalidrawOptions {
  /** The engine's SVG of the same page: icons, colours and connector routes. */
  svg?: string | null;
}

export const DRAWING_FONT_FAMILY = 6;
const FONT_SIZE = 16;
const LABEL_SIZE = 14;
const LINE_HEIGHT = 1.25;
const ICON_SIZE = 48;
const DEFAULT_STROKE = "#1e1e1e";
const FRAME_STROKE = "#94a3b8";

type El = Record<string, unknown>;

interface SvgNodeInfo {
  fill?: string;
  stroke?: string;
  icon?: { symbol: string; x: number; y: number; w: number; h: number };
}

let seedCounter = 1;
const seed = (): number =>
  (seedCounter = (seedCounter * 1103515245 + 12345) % 2147483647);

function base(
  id: string,
  type: string,
  x: number,
  y: number,
  w: number,
  h: number,
): El {
  return {
    id,
    type,
    x,
    y,
    width: w,
    height: h,
    angle: 0,
    strokeColor: DEFAULT_STROKE,
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 1,
    strokeStyle: "solid",
    roughness: 0,
    opacity: 100,
    groupIds: [],
    frameId: null,
    roundness: null,
    seed: seed(),
    version: 1,
    versionNonce: seed(),
    isDeleted: false,
    boundElements: null,
    updated: 1,
    link: null,
    locked: false,
  };
}

const unescapeXml = (s: string): string =>
  s
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");

function parseSvg(svg: string | null | undefined) {
  const nodes = new Map<string, SvgNodeInfo>();
  const paths = new Map<string, Point[]>();
  const symbols = new Map<string, string>();
  if (!svg) return { nodes, paths, symbols };
  for (const m of svg.matchAll(
    /<symbol id="([^"]+)"[^>]*>\s*<image href="(data:[^"]+)"/g,
  )) {
    symbols.set(m[1], unescapeXml(m[2]));
  }
  const groups = svg.split(/(?=<g data-(?:node|connector)-id=")/);
  for (const g of groups) {
    const node = /^<g data-node-id="([^"]*)"/.exec(g);
    if (node) {
      const info: SvgNodeInfo = {};
      const rect = /<rect [^>]*>/.exec(g)?.[0] ?? "";
      const fill = /fill="(#[0-9a-fA-F]{3,8})"/.exec(rect)?.[1];
      const stroke = /stroke="(#[0-9a-fA-F]{3,8})"/.exec(rect)?.[1];
      if (fill) info.fill = fill;
      if (stroke) info.stroke = stroke;
      const use =
        /<use href="#([^"]+)" x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"/.exec(
          g,
        );
      if (use) {
        info.icon = {
          symbol: use[1],
          x: Number(use[2]),
          y: Number(use[3]),
          w: Number(use[4]),
          h: Number(use[5]),
        };
      }
      nodes.set(unescapeXml(node[1]), info);
      continue;
    }
    const conn = /^<g data-connector-id="([^"]*)"/.exec(g);
    if (conn) {
      const d = /<path d="(M[^"]*)"/.exec(g)?.[1];
      if (d) {
        const nums = d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
        const pts: Point[] = [];
        for (let i = 0; i + 1 < nums.length; i += 2)
          pts.push({ x: nums[i], y: nums[i + 1] });
        if (pts.length >= 2) paths.set(unescapeXml(conn[1]), pts);
      }
    }
  }
  return { nodes, paths, symbols };
}

function toBase64DataUrl(dataUrl: string): string | null {
  const m = /^data:([^;,]+)(?:;charset=[^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl);
  if (!m) return null;
  if (m[2]) return `data:${m[1]};base64,${m[3]}`;
  let text: string;
  try {
    text = decodeURIComponent(m[3]);
  } catch {
    return null;
  }
  return `data:${m[1]};base64,${Buffer.from(text, "utf8").toString("base64")}`;
}

function hashId(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

function textEl(
  id: string,
  text: string,
  cx: number,
  cy: number,
  size: number,
  containerId: string | null,
  verticalAlign: "top" | "middle" | "bottom",
): El {
  const lines = text.split("\n");
  const w = Math.max(...lines.map((l) => l.length)) * size * 0.55;
  const h = lines.length * size * LINE_HEIGHT;
  return {
    ...base(id, "text", cx - w / 2, cy - h / 2, w, h),
    text,
    originalText: text,
    fontSize: size,
    fontFamily: DRAWING_FONT_FAMILY,
    textAlign: "center",
    verticalAlign,
    containerId,
    autoResize: true,
    lineHeight: LINE_HEIGHT,
  };
}

function shapeType(node: OfkSceneNode): "rectangle" | "diamond" | "ellipse" {
  const hint = String(
    node.content?.shape ?? node.appearance?.shape ?? node.kind,
  ).toLowerCase();
  if (/diamond|decision|rhombus/.test(hint)) return "diamond";
  if (/ellipse|circle|oval|terminator|start|end/.test(hint)) return "ellipse";
  return "rectangle";
}

function addBound(el: El, ref: { type: string; id: string }): void {
  const list =
    (el.boundElements as { type: string; id: string }[] | null) ?? [];
  list.push(ref);
  el.boundElements = list;
}

/** One page of a scene as a serialized Excalidraw scene (`elements`, `appState`, `files`). */
export function ofkSceneToExcalidraw(
  scene: OfkSceneInput,
  options: OfkToExcalidrawOptions = {},
): string {
  const page =
    scene.document.pages.find((p) => p.id === scene.pageId) ??
    scene.document.pages[0];
  const svg = parseSvg(options.svg);
  const byId = new Map(page.nodes.map((n) => [n.id, n]));
  const abs = new Map<string, Point>();
  const position = (n: OfkSceneNode): Point => {
    const hit = abs.get(n.id);
    if (hit) return hit;
    const parent = n.parentId ? byId.get(n.parentId) : undefined;
    const origin = parent ? position(parent) : { x: 0, y: 0 };
    const p = {
      x: origin.x + n.transform.translation.x,
      y: origin.y + n.transform.translation.y,
    };
    abs.set(n.id, p);
    return p;
  };
  const groupChain = (n: OfkSceneNode): string[] => {
    const chain: string[] = [];
    let cur: OfkSceneNode | undefined = n;
    while (cur) {
      if (cur.kind === "group") chain.push(`ofk-group-${cur.id}`);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
    return chain;
  };

  const shapes = new Map<string, El>();
  const elements: El[] = [];
  const files: Record<string, unknown> = {};
  const ordered = [...page.nodes].sort(
    (a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0),
  );

  for (const node of ordered) {
    const { x, y } = position(node);
    const { width, height } = node.size;
    const container = node.kind === "frame" || node.kind === "group";
    const info = svg.nodes.get(node.id);
    const rect = base(`ofk-${node.id}`, shapeType(node), x, y, width, height);
    if (container) {
      rect.strokeColor = info?.stroke ?? FRAME_STROKE;
      rect.strokeStyle = "dashed";
    } else {
      rect.strokeColor = info?.stroke ?? DEFAULT_STROKE;
      rect.backgroundColor = info?.fill ?? "transparent";
    }
    if (rect.type !== "diamond") rect.roundness = { type: 3 };
    rect.groupIds = groupChain(node);
    shapes.set(node.id, rect);
    elements.push(rect);

    const iconData = info?.icon && svg.symbols.get(info.icon.symbol);
    const dataUrl = iconData ? toBase64DataUrl(iconData) : null;
    if (dataUrl && info?.icon) {
      const fileId = hashId(dataUrl);
      files[fileId] = {
        mimeType: "image/svg+xml",
        id: fileId,
        dataURL: dataUrl,
        created: 1,
      };
      const ic = info.icon;
      const w = ic.w || ICON_SIZE;
      const h = ic.h || ICON_SIZE;
      const image: El = {
        ...base(`ofk-icon-${node.id}`, "image", x + ic.x, y + ic.y, w, h),
        status: "saved",
        fileId,
        scale: [1, 1],
        crop: null,
      };
      image.groupIds = groupChain(node);
      elements.push(image);
    }

    const label = node.content?.label;
    if (label) {
      const sub = !container && node.content?.subLabel;
      const text = sub ? `${label}\n${sub}` : label;
      const align = container ? "top" : dataUrl ? "bottom" : "middle";
      const t = textEl(
        `ofk-text-${node.id}`,
        text,
        x + width / 2,
        y + height / 2,
        container ? FONT_SIZE : LABEL_SIZE,
        rect.id as string,
        align,
      );
      t.groupIds = groupChain(node);
      addBound(rect, { type: "text", id: t.id as string });
      elements.push(t);
    }
  }

  for (const conn of page.connectors) {
    const from = shapes.get(conn.source.nodeId);
    const to = shapes.get(conn.target.nodeId);
    if (!from || !to) continue;
    const centre = (e: El): Point => ({
      x: (e.x as number) + (e.width as number) / 2,
      y: (e.y as number) + (e.height as number) / 2,
    });
    const pts = svg.paths.get(conn.id) ?? [centre(from), centre(to)];
    const [first] = pts;
    const xs = pts.map((p) => p.x - first.x);
    const ys = pts.map((p) => p.y - first.y);
    const arrow = base(
      `ofk-edge-${conn.id}`,
      "arrow",
      first.x,
      first.y,
      Math.max(...xs) - Math.min(...xs),
      Math.max(...ys) - Math.min(...ys),
    );
    arrow.points = pts.map((p) => [p.x - first.x, p.y - first.y]);
    arrow.startBinding = { elementId: from.id, focus: 0, gap: 1 };
    arrow.endBinding = { elementId: to.id, focus: 0, gap: 1 };
    arrow.startArrowhead = conn.appearance?.markerStart ? "arrow" : null;
    arrow.endArrowhead =
      conn.appearance?.markerEnd && conn.appearance.markerEnd !== "none"
        ? "arrow"
        : null;
    arrow.lastCommittedPoint = null;
    addBound(from, { type: "arrow", id: arrow.id as string });
    addBound(to, { type: "arrow", id: arrow.id as string });
    elements.push(arrow);
    const labelText = conn.labels?.map((l) => l.text).join("\n");
    if (labelText) {
      const mid = pts[Math.floor((pts.length - 1) / 2)];
      const next = pts[Math.floor(pts.length / 2)];
      const t = textEl(
        `ofk-edge-text-${conn.id}`,
        labelText,
        (mid.x + next.x) / 2,
        (mid.y + next.y) / 2,
        LABEL_SIZE,
        arrow.id as string,
        "middle",
      );
      addBound(arrow, { type: "text", id: t.id as string });
      elements.push(t);
    }
  }

  return JSON.stringify({
    type: "excalidraw",
    version: 2,
    source: "ofk",
    elements,
    appState: {
      viewBackgroundColor: "#ffffff",
      currentItemFontFamily: DRAWING_FONT_FAMILY,
      currentItemRoughness: 0,
    },
    files,
  });
}
