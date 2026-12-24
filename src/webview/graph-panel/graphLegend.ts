/**
 * Colour legend for the graph's visible categories. One entry per category
 * in the current palette; swatch shape comes from the canvas category model.
 */
import type { LegendEntry } from "./foam/lib/palette";

interface GraphLegendHandle {
  el: HTMLElement;
  render(entries: readonly LegendEntry[]): void;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createGraphLegend(): GraphLegendHandle {
  const legend = el("div", "graph-legend");
  legend.id = "graphLegend";
  legend.setAttribute("role", "group");
  legend.setAttribute("aria-label", "Colour legend");
  legend.hidden = true;

  return {
    el: legend,
    render(entries) {
      legend.hidden = entries.length === 0;
      const list = el("ul", "graph-legend-list");
      for (const entry of entries) {
        const row = el("li", "graph-legend-row");
        row.dataset.key = entry.key;
        const swatch = el("span", "graph-swatch");
        if (entry.shape === "ring") {
          swatch.dataset.shape = "ring";
          swatch.style.borderColor = entry.color;
        } else {
          swatch.style.backgroundColor = entry.color;
        }
        swatch.dataset.color = entry.color;
        row.append(
          swatch,
          el("span", "graph-legend-label", entry.label),
          el("span", "graph-legend-count", entry.count.toLocaleString("en-US")),
        );
        list.append(row);
      }
      legend.replaceChildren(list);
    },
  };
}
