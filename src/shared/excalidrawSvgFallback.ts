// src/shared/excalidrawSvgFallback.ts
//
// DOM-free SVG renderer for Excalidraw scenes. The extension host has no DOM,
// so Excalidraw's own exportToSvg cannot run there; this draws the basic
// element set (rectangle, diamond, ellipse, line, arrow, freedraw, text) as
// plain strings. Drawings saved from the editor still carry the full-fidelity
// __svgPreview; this only fills in drawings that were authored without one.

interface El {
  type?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  angle?: number;
  strokeColor?: string;
  backgroundColor?: string;
  strokeWidth?: number;
  strokeStyle?: string;
  opacity?: number;
  isDeleted?: boolean;
  roundness?: unknown;
  points?: [number, number][];
  text?: string;
  fontSize?: number;
  fontFamily?: number;
  textAlign?: string;
  lineHeight?: number;
  endArrowhead?: string | null;
  startArrowhead?: string | null;
}

export interface ExcalidrawSceneInput {
  elements?: unknown[];
  appState?: { viewBackgroundColor?: string } | null;
}

const PADDING = 10;

const esc = (s: string): string =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const num = (v: unknown, d = 0): number =>
  typeof v === "number" && Number.isFinite(v) ? v : d;

const color = (v: string | undefined, fallback: string): string =>
  !v || v === "transparent" ? fallback : esc(v);

function dash(style: string | undefined, w: number): string {
  if (style === "dashed") return ` stroke-dasharray="${w * 4} ${w * 3}"`;
  if (style === "dotted") return ` stroke-dasharray="${w} ${w * 3}"`;
  return "";
}

function stroke(el: El): string {
  const w = num(el.strokeWidth, 1);
  return `stroke="${color(el.strokeColor, "#1e1e1e")}" stroke-width="${w}"${dash(el.strokeStyle, w)} stroke-linecap="round" stroke-linejoin="round"`;
}

function fill(el: El): string {
  return `fill="${color(el.backgroundColor, "none")}"`;
}

function pts(points: [number, number][], ox: number, oy: number): string {
  return points.map(([px, py]) => `${ox + px},${oy + py}`).join(" ");
}

function arrowhead(
  tip: [number, number],
  from: [number, number],
  size: number,
): string {
  const a = Math.atan2(tip[1] - from[1], tip[0] - from[0]);
  const spread = Math.PI / 7;
  const p = (da: number): string =>
    `${tip[0] - size * Math.cos(a + da)},${tip[1] - size * Math.sin(a + da)}`;
  return `${p(spread)} ${tip[0]},${tip[1]} ${p(-spread)}`;
}

function renderText(el: El, x: number, y: number, w: number): string {
  const fontSize = num(el.fontSize, 20);
  const lineHeight = fontSize * num(el.lineHeight, 1.25);
  const family =
    el.fontFamily === 3
      ? "Cascadia, Menlo, Consolas, monospace"
      : el.fontFamily === 6
        ? "Nunito, Helvetica, Arial, sans-serif"
        : "Helvetica, Arial, sans-serif";
  const align = el.textAlign ?? "left";
  const anchor =
    align === "center" ? "middle" : align === "right" ? "end" : "start";
  const tx = align === "center" ? x + w / 2 : align === "right" ? x + w : x;
  const lines = (el.text ?? "").split("\n");
  const spans = lines
    .map(
      (line, i) =>
        `<text x="${tx}" y="${y + lineHeight * i + fontSize}" text-anchor="${anchor}" xml:space="preserve">${esc(line)}</text>`,
    )
    .join("");
  return `<g font-size="${fontSize}" font-family="${family}" fill="${color(el.strokeColor, "#1e1e1e")}">${spans}</g>`;
}

function renderElement(el: El): string | null {
  const x = num(el.x);
  const y = num(el.y);
  const w = num(el.width);
  const h = num(el.height);
  let body: string;
  switch (el.type) {
    case "rectangle": {
      const r = el.roundness ? Math.min(w, h) * 0.12 : 0;
      body = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${fill(el)} ${stroke(el)}/>`;
      break;
    }
    case "diamond":
      body = `<polygon points="${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}" ${fill(el)} ${stroke(el)}/>`;
      break;
    case "ellipse":
      body = `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" ${fill(el)} ${stroke(el)}/>`;
      break;
    case "line":
    case "arrow":
    case "freedraw": {
      const points = Array.isArray(el.points) ? el.points : [];
      if (points.length < 2) return null;
      body = `<polyline points="${pts(points, x, y)}" fill="none" ${stroke(el)}/>`;
      if (el.type === "arrow") {
        const size = 8 + num(el.strokeWidth, 1) * 2;
        const abs = points.map(([px, py]): [number, number] => [
          x + px,
          y + py,
        ]);
        if (el.endArrowhead !== null) {
          body += `<polyline points="${arrowhead(abs[abs.length - 1], abs[abs.length - 2], size)}" fill="none" ${stroke(el)}/>`;
        }
        if (el.startArrowhead) {
          body += `<polyline points="${arrowhead(abs[0], abs[1], size)}" fill="none" ${stroke(el)}/>`;
        }
      }
      break;
    }
    case "text":
      body = renderText(el, x, y, w);
      break;
    default:
      return null;
  }
  const angle = num(el.angle);
  const opacity = num(el.opacity, 100);
  const attrs = [
    angle
      ? ` transform="rotate(${(angle * 180) / Math.PI} ${x + w / 2} ${y + h / 2})"`
      : "",
    opacity < 100 ? ` opacity="${opacity / 100}"` : "",
  ].join("");
  return attrs ? `<g${attrs}>${body}</g>` : body;
}

/** A standalone SVG string for the scene, or null when nothing is drawable. */
export function renderExcalidrawSvg(
  scene: ExcalidrawSceneInput,
): string | null {
  const live = (scene.elements ?? []).filter(
    (e): e is El => !!e && typeof e === "object" && !(e as El).isDeleted,
  );
  const parts: string[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of live) {
    const part = renderElement(el);
    if (!part) continue;
    parts.push(part);
    const x = num(el.x);
    const y = num(el.y);
    // A line/arrow's width is its points' extent, which can run left of or
    // above x/y, so its points (not x + width) are its bounds.
    const points = el.points?.length ? el.points : null;
    const xs = points ? [] : [x, x + num(el.width)];
    const ys = points ? [] : [y, y + num(el.height)];
    for (const [px, py] of points ?? []) {
      xs.push(x + num(px));
      ys.push(y + num(py));
    }
    minX = Math.min(minX, ...xs);
    maxX = Math.max(maxX, ...xs);
    minY = Math.min(minY, ...ys);
    maxY = Math.max(maxY, ...ys);
  }
  if (parts.length === 0) return null;
  const width = maxX - minX + PADDING * 2;
  const height = maxY - minY + PADDING * 2;
  const bg = scene.appState?.viewBackgroundColor ?? "#ffffff";
  return (
    `<svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">` +
    `<rect x="0" y="0" width="${width}" height="${height}" fill="${esc(bg)}"/>` +
    `<g transform="translate(${PADDING - minX} ${PADDING - minY})">${parts.join("")}</g></svg>`
  );
}
