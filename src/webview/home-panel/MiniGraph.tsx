/**
 * MiniGraph.tsx — the open note and up to 12 neighbours as a small SVG.
 * Every node is a focusable button-role group; the svg label lists the
 * neighbours as a text alternative. Labels hide when the panel is narrow.
 */

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type {
  HomeNeighbour,
  HomeNoteRef,
} from "../../shared/payloads/homePayloads";
import { runAction } from "./homeActions";
import { layoutMiniGraph, MINI_GRAPH_MAX_NODES } from "./miniGraphLayout";

const DEFAULT_WIDTH = 276;
const HEIGHT = 160;

export interface MiniGraphProps {
  centre?: HomeNoteRef;
  neighbours: HomeNeighbour[];
  /** Fallback name for the centre when the model has none. */
  title: string;
}

export function miniGraphLabel(
  title: string,
  neighbours: HomeNeighbour[],
): string {
  const names = neighbours.map((n) =>
    n.broken ? `${n.title} (broken)` : n.title,
  );
  return names.length
    ? `Neighbourhood graph for ${title}: ${names.join(", ")}`
    : `Neighbourhood graph for ${title}: no linked notes`;
}

function onNodeKey(event: KeyboardEvent<SVGGElement>, actionId: string): void {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    runAction(actionId);
  }
}

export function MiniGraph({ centre, neighbours, title }: MiniGraphProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(DEFAULT_WIDTH);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const next = Math.round(entries[0]?.contentRect.width ?? 0);
      if (next > 0) setWidth(next);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const shown = neighbours.slice(0, MINI_GRAPH_MAX_NODES);
  const name = centre?.title ?? title;
  const layout = layoutMiniGraph({
    count: shown.length,
    width,
    height: HEIGHT,
  });
  const { centre: c } = layout;

  return (
    <div ref={ref} className="home-graph">
      <svg
        role="group"
        aria-label={miniGraphLabel(name, shown)}
        width={width}
        height={HEIGHT}
        viewBox={`0 0 ${width} ${HEIGHT}`}
      >
        {layout.points.map((p) => {
          const n = shown[p.index];
          return (
            <line
              key={`e-${n.path}`}
              className={
                n.broken
                  ? "home-graph-edge home-graph-edge-broken"
                  : "home-graph-edge"
              }
              x1={c.x}
              y1={c.y}
              x2={p.x}
              y2={p.y}
            />
          );
        })}
        {layout.points.map((p) => {
          const n = shown[p.index];
          const label = n.broken ? `${n.title} (broken link)` : n.title;
          const right = p.x >= c.x;
          return (
            <g
              key={`n-${n.path}`}
              role="button"
              tabIndex={0}
              aria-label={label}
              className="home-graph-node"
              onClick={() => runAction(n.actionId)}
              onKeyDown={(e) => onNodeKey(e, n.actionId)}
            >
              <title>{n.title}</title>
              <circle
                className={
                  n.broken
                    ? "home-graph-dot home-graph-dot-broken"
                    : "home-graph-dot"
                }
                cx={p.x}
                cy={p.y}
                r={5}
              />
              {layout.showLabels ? (
                <text
                  className="home-graph-label"
                  x={p.x + (right ? 9 : -9)}
                  y={p.y + 3}
                  textAnchor={right ? "start" : "end"}
                >
                  {n.title}
                </text>
              ) : null}
            </g>
          );
        })}
        <circle className="home-graph-centre" cx={c.x} cy={c.y} r={11} />
        <circle className="home-graph-halo" cx={c.x} cy={c.y} r={16} />
      </svg>
    </div>
  );
}
