/**
 * The Inspector's local graph (spec 143): the open note plus its 1 or 2 hop
 * neighbours drawn on a small canvas with the graph panel's own painter,
 * palette and node look, so a missing note is the same dashed ring. The
 * current note is ringed; a click on a node reports its id. Lives here, not
 * under features/, so the Inspector reuses it without importing a sibling
 * feature.
 */
import { Painter } from "./foam/lib/painter";
import {
  FOCUS_RING_WIDTH_PX,
  getLinkColor,
  getNodeFillAndBorder,
  getNodeLabelColor,
  getNodeLabelText,
  MISSING_RING_DASH_PX,
  MISSING_RING_WIDTH_PX,
} from "./foam/lib/colors";
import { getDefaultStyle } from "./foam/lib/defaults";
import {
  computeLocalGraph,
  radialLayout,
  type Point,
} from "./foam/lib/local-graph";
import { selectLabels, type LabelCandidate } from "./foam/lib/label-selection";
import { isMissingNode } from "./foam/lib/palette";
import { resolveStyle, mergeStyles } from "./foam/lib/style";
import type { NodeInfo } from "./foam/protocol";
import { resolveNodeType } from "./graphWebviewHelpers";
import type { LocalGraphResultPayload } from "../../shared/messageTypes";

export const LOCAL_GRAPH_HEIGHT_PX = 240;
const LABEL_Y_OFFSET = 3;

export interface LocalGraphViewOptions {
  /** Called with a node id when a node is clicked. */
  onNodeClick: (nodeId: string) => void;
}

export interface LocalGraphViewHandle {
  /** Draws `data` around its current note at `hops` (1 or 2). */
  render(data: LocalGraphResultPayload, hops: number): void;
  /** Node count of the last render (0 when the note has no links). */
  nodeCount(): number;
  dispose(): void;
}

interface Placed {
  id: string;
  point: Point;
  radius: number;
}

function nodeInfoOf(
  node: LocalGraphResultPayload["nodes"][number],
  active: boolean,
): NodeInfo {
  const type = resolveNodeType({
    nodeId: node.nodeId,
    title: node.title,
    kind: node.kind,
    isActive: active,
    isMissing: node.isMissing,
    uri: node.uri,
    workspacePath: node.workspacePath,
  });
  return {
    id: node.nodeId,
    type,
    title: node.title,
    properties: { isMissing: type === "placeholder", isActive: active },
    tags: [],
  };
}

export function mountLocalGraphView(
  container: HTMLElement,
  options: LocalGraphViewOptions,
): LocalGraphViewHandle {
  const canvas = document.createElement("canvas");
  canvas.className = "inspector-local-graph-canvas";
  canvas.setAttribute("role", "img");
  container.append(canvas);

  const painter = new Painter();
  let placed: Placed[] = [];
  let count = 0;

  const onClick = (event: MouseEvent): void => {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    let best: Placed | null = null;
    let bestDistance = Infinity;
    for (const p of placed) {
      const d = Math.hypot(p.point.x - x, p.point.y - y);
      if (d <= p.radius + 4 && d < bestDistance) {
        best = p;
        bestDistance = d;
      }
    }
    if (best) options.onNodeClick(best.id);
  };
  canvas.addEventListener("click", onClick);

  return {
    render(data, hops) {
      const nodesById = new Map(data.nodes.map((n) => [n.nodeId, n]));
      const current = data.currentNodeId;
      const local = current
        ? computeLocalGraph(
            {
              nodes: data.nodes.map((n) => ({ id: n.nodeId })),
              links: data.edges,
            },
            current,
            hops,
          )
        : { nodeIds: new Set<string>(), links: [] };
      count = local.nodeIds.size;
      placed = [];

      const width = Math.max(container.clientWidth, 160);
      const height = LOCAL_GRAPH_HEIGHT_PX;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      if (!current || count === 0) return;

      const style = resolveStyle(
        mergeStyles(null, { colorMode: "type" }),
        getDefaultStyle(),
      );
      const positions = radialLayout(local, current, { width, height });
      const degree = new Map<string, number>();
      for (const l of local.links) {
        degree.set(l.source, (degree.get(l.source) ?? 0) + 1);
        degree.set(l.target, (degree.get(l.target) ?? 0) + 1);
      }
      const infos = new Map<string, NodeInfo>();
      for (const id of local.nodeIds) {
        const node = nodesById.get(id);
        if (node) infos.set(id, nodeInfoOf(node, id === current));
      }

      // Links first, under the nodes.
      ctx.lineWidth = 1;
      for (const l of local.links) {
        const a = positions.get(l.source);
        const b = positions.get(l.target);
        if (!a || !b) continue;
        const target = infos.get(l.target);
        const missing = !!target && isMissingNode(target);
        ctx.strokeStyle = getLinkColor(
          "regular",
          infos.get(l.source)?.type ?? "note",
          target?.type ?? "note",
          style,
          missing,
        );
        ctx.setLineDash(missing ? [...MISSING_RING_DASH_PX] : []);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      const candidates: LabelCandidate[] = [];
      ctx.font = `${style.fontSize}px ${style.fontFamily}`;
      for (const [id, info] of infos) {
        const point = positions.get(id);
        if (!point) continue;
        const radius =
          id === current ? 8 : 4 + 1.5 * Math.sqrt(degree.get(id) ?? 0);
        placed.push({ id, point, radius });
        const state = id === current ? "highlighted" : "regular";
        const paint = getNodeFillAndBorder(info, state, style, "type", []);
        if (paint.dashed) {
          painter.ring(
            point.x,
            point.y,
            radius,
            paint.fill,
            Math.min(MISSING_RING_WIDTH_PX, radius * 0.6),
            [...MISSING_RING_DASH_PX],
          );
        } else {
          painter.circle(point.x, point.y, radius, paint.fill, paint.border);
        }
        if (paint.focusRing) {
          painter.ring(
            point.x,
            point.y,
            radius + FOCUS_RING_WIDTH_PX,
            paint.focusRing,
            FOCUS_RING_WIDTH_PX,
          );
        }
        const text = getNodeLabelText(info);
        const textWidth = ctx.measureText(text).width;
        candidates.push({
          id,
          degree: degree.get(id) ?? 0,
          x: point.x - textWidth / 2,
          y: point.y + radius + LABEL_Y_OFFSET,
          width: textWidth,
          height: style.fontSize,
        });
      }

      const labelled = selectLabels({
        mode: "always",
        zoom: 1,
        focusIds: new Set([current]),
        neighborIds: new Set(),
        nodes: candidates,
      });
      for (const c of candidates) {
        if (!labelled.has(c.id)) continue;
        const info = infos.get(c.id);
        if (!info) continue;
        painter.text(
          getNodeLabelText(info),
          c.x + c.width / 2,
          c.y,
          style.fontSize,
          style.fontFamily,
          getNodeLabelColor(
            c.id === current ? "highlighted" : "regular",
            1,
            style,
            isMissingNode(info),
          ),
        );
      }
      painter.paint(ctx);
      canvas.setAttribute(
        "aria-label",
        `Local graph: ${count} ${count === 1 ? "note" : "notes"} within ${hops} ${hops === 1 ? "hop" : "hops"}`,
      );
    },
    nodeCount: () => count,
    dispose() {
      canvas.removeEventListener("click", onClick);
      canvas.remove();
    },
  };
}
