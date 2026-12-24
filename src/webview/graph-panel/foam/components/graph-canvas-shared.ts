import type { GraphModelLink } from "../lib/types";
import type { VisibleGraph } from "../lib/graph-view-model";

export interface GraphCanvasDataState {
  nodes: Array<{ id: string }>;
  links: GraphModelLink[];
}

export interface KeyboardNavNode {
  id: string;
  x?: number;
  y?: number;
}

/**
 * The next visible node for an arrow key, Home or End. Arrows pick the
 * nearest node in that screen direction (with a perpendicular penalty); when
 * nothing lies that way they wrap through the id-sorted list.
 */
export function nextKeyboardNode(
  nodes: readonly KeyboardNavNode[],
  currentId: string | null,
  key: string,
  visibleIds: ReadonlySet<string>,
): string | null {
  const visible = nodes
    .filter((n) => visibleIds.has(n.id))
    .sort((a, b) => a.id.localeCompare(b.id));
  if (visible.length === 0) return null;
  if (key === "Home") return visible[0].id;
  if (key === "End") return visible[visible.length - 1].id;
  const currentIndex = currentId
    ? visible.findIndex((n) => n.id === currentId)
    : -1;
  if (currentIndex < 0) {
    return key === "ArrowLeft" || key === "ArrowUp"
      ? visible[visible.length - 1].id
      : visible[0].id;
  }
  const current = visible[currentIndex];
  if (current.x === undefined || current.y === undefined) return current.id;
  const dx = (n: KeyboardNavNode): number => (n.x ?? 0) - current.x!;
  const dy = (n: KeyboardNavNode): number => (n.y ?? 0) - current.y!;
  const candidate = visible
    .filter(
      (n) => n.id !== current.id && n.x !== undefined && n.y !== undefined,
    )
    .map((n) => {
      const x = dx(n);
      const y = dy(n);
      let score: number;
      switch (key) {
        case "ArrowRight":
          score = x > 0 ? x + Math.abs(y) * 1.5 : Number.POSITIVE_INFINITY;
          break;
        case "ArrowLeft":
          score = x < 0 ? -x + Math.abs(y) * 1.5 : Number.POSITIVE_INFINITY;
          break;
        case "ArrowDown":
          score = y > 0 ? y + Math.abs(x) * 1.5 : Number.POSITIVE_INFINITY;
          break;
        case "ArrowUp":
          score = y < 0 ? -y + Math.abs(x) * 1.5 : Number.POSITIVE_INFINITY;
          break;
        default:
          return { id: n.id, score: Number.POSITIVE_INFINITY };
      }
      return { id: n.id, score };
    })
    .filter((n) => Number.isFinite(n.score))
    .sort((a, b) => a.score - b.score || a.id.localeCompare(b.id))[0];
  if (candidate) return candidate.id;
  const delta = key === "ArrowRight" || key === "ArrowDown" ? 1 : -1;
  return visible[(currentIndex + delta + visible.length) % visible.length].id;
}

export function buildAppendSelectionDetail(event: MouseEvent): {
  append: boolean;
} {
  return { append: event.getModifierState("Shift") };
}

export function createGraphCanvasInteractionHandlers(
  container: HTMLElement,
  emit: (eventName: string, detail: unknown) => void,
): {
  onNodeHover: (node: { id: string } | null) => void;
  onNodeClick: (node: { id: string }, event: MouseEvent) => void;
  onBackgroundClick: (event: MouseEvent) => void;
  dispose: () => void;
} {
  const handleMouseLeave = () => {
    emit("canvas-node-hover", null);
  };

  container.addEventListener("mouseleave", handleMouseLeave);

  return {
    onNodeHover: (node) => {
      emit("canvas-node-hover", node?.id ?? null);
      container.style.cursor = node ? "pointer" : "default";
    },
    onNodeClick: (node, event) => {
      emit("canvas-node-click", {
        nodeId: node.id,
        ...buildAppendSelectionDetail(event),
      });
    },
    onBackgroundClick: (event) => {
      emit("canvas-background-click", buildAppendSelectionDetail(event));
    },
    dispose: () => {
      container.removeEventListener("mouseleave", handleMouseLeave);
    },
  };
}

export function syncVisibleGraphData(
  data: GraphCanvasDataState,
  visibleGraph: VisibleGraph,
): void {
  const nodeIdsToAdd = new Set(visibleGraph.nodes.map((node) => node.id));
  const nodeIdsToRemove = new Set<string>();

  for (const node of data.nodes) {
    if (nodeIdsToAdd.has(node.id)) {
      nodeIdsToAdd.delete(node.id);
    } else {
      nodeIdsToRemove.add(node.id);
    }
  }

  for (const id of nodeIdsToRemove) {
    const idx = data.nodes.findIndex((node) => node.id === id);
    if (idx !== -1) data.nodes.splice(idx, 1);
  }
  for (const id of nodeIdsToAdd) {
    data.nodes.push({ id });
  }

  data.links = visibleGraph.links.map((link) => ({ ...link }));
}

/**
 * Flattens canvas layers (bottom first) onto a `background` fill and returns
 * a PNG data URL, or null when there is nothing drawn yet. Used by Export.
 */
export function composeCanvasImage(
  layers: ReadonlyArray<HTMLCanvasElement | null | undefined>,
  background: string,
): string | null {
  const drawn = layers.filter(
    (c): c is HTMLCanvasElement => !!c && c.width > 0 && c.height > 0,
  );
  if (drawn.length === 0) return null;
  const out = document.createElement("canvas");
  out.width = drawn[0].width;
  out.height = drawn[0].height;
  const ctx = out.getContext("2d");
  if (!ctx) return null;
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, out.width, out.height);
  }
  for (const layer of drawn) ctx.drawImage(layer, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}

/** True when the user asked the OS for reduced motion (read each call, so it follows live changes). */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** A camera/zoom transition length: 0 under reduced motion (spec 143). */
export function motionDuration(ms: number): number {
  return prefersReducedMotion() ? 0 : ms;
}

/**
 * Directional particles a link requests. Zero at rest: only links in the
 * focus set animate, and never under reduced motion or `linkFlow: off`.
 */
export function particleCountFor(
  linkState: "regular" | "highlighted" | "lessened",
  animate: "forward" | "off" | "reverse",
): number {
  if (animate === "off" || linkState !== "highlighted") return 0;
  return prefersReducedMotion() ? 0 : 1;
}
