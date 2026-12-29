/**
 * The graph's bottom canvas cluster: zoom out, percentage readout, zoom in,
 * Fit, Reset and the Links/Folders and 2D/3D switches, with one roving tab
 * stop and arrow-key navigation. F/0 live on the canvas itself.
 */
import { createFloatingBar } from "../core/uiDomPanels";
import { createButton, createIconButton } from "../core/uiDomButtons";
import { createGraphViewSwitches } from "./graphViewSwitch";
import type { FoamGraph } from "./foam/foam-graph";
import {
  normalizeGraphSettings,
  type GraphViewSettings,
} from "./graphSettings";

const ZOOM_STEP = 1.5;

interface GraphToolbarOptions {
  graph: FoamGraph;
  getSettings: () => GraphViewSettings;
  onSettingsChange(next: GraphViewSettings): void;
  onReset(): void;
}

interface GraphToolbarHandle {
  el: HTMLElement;
  render(settings: GraphViewSettings): void;
  updateReadout(value?: number | null): void;
  applyRoving(): void;
}

export function createGraphToolbar(
  opts: GraphToolbarOptions,
): GraphToolbarHandle {
  const divider = (): HTMLElement => {
    const rule = document.createElement("span");
    rule.className = "graph-toolbar-divider";
    rule.setAttribute("aria-hidden", "true");
    return rule;
  };

  const readout = createButton({
    label: "100%",
    variant: "ghost",
    size: "sm",
    extraClass: "graph-zoom-readout",
    title: "Current zoom. Click to fit graph to view.",
    onClick: () => opts.graph.fitView(),
  });
  readout.id = "graphZoomReadout";

  const updateReadout = (value?: number | null): void => {
    const pct =
      value !== undefined
        ? value
        : typeof opts.graph.zoomPercent === "function"
          ? opts.graph.zoomPercent()
          : 100;
    const label = readout.querySelector(".ui-button-label");
    if (label) label.textContent = pct === null ? "3D" : `${pct}%`;
  };

  const switches = createGraphViewSwitches((key, value) =>
    opts.onSettingsChange(
      normalizeGraphSettings({ ...opts.getSettings(), [key]: value }),
    ),
  );

  const replayButton = createButton({
    label: "Replay entrance",
    variant: "ghost",
    size: "sm",
    iconStart: "refresh",
    extraClass: "graph-replay-entrance",
    title: "Replay the 2D entrance",
    onClick: () => {
      opts.graph.replayEntrance();
      updateReadout();
    },
  });
  replayButton.id = "graphReplayEntrance";

  const bar = createFloatingBar({
    label: "Graph view",
    children: [
      createIconButton({
        icon: "zoom-out",
        label: "Zoom out",
        size: "sm",
        onClick: () => {
          opts.graph.zoomBy(1 / ZOOM_STEP);
          updateReadout();
        },
      }),
      readout,
      createIconButton({
        icon: "zoom-in",
        label: "Zoom in",
        size: "sm",
        onClick: () => {
          opts.graph.zoomBy(ZOOM_STEP);
          updateReadout();
        },
      }),
      createIconButton({
        icon: "screen-full",
        label: "Fit graph to view",
        size: "sm",
        onClick: () => opts.graph.fitView(),
      }),
      createIconButton({
        icon: "discard",
        label: "Reset view",
        size: "sm",
        onClick: () => opts.onReset(),
      }),
      replayButton,
      divider(),
      switches.structure,
      divider(),
      switches.viewMode,
    ],
  });
  bar.classList.add("graph-toolbar");
  bar.id = "graphToolbar";

  let toolbarStop = 0;
  const items = (): HTMLElement[] =>
    Array.from(
      bar.querySelectorAll<HTMLElement>("button:not(:disabled):not([hidden])"),
    );

  const applyRoving = (): void => {
    items().forEach((item, i) => {
      item.tabIndex = i === toolbarStop ? 0 : -1;
    });
  };

  bar.addEventListener(
    "keydown",
    (event) => {
      const all = items();
      const current = all.indexOf(event.target as HTMLElement);
      if (current < 0) return;
      let next: number;
      switch (event.key) {
        case "ArrowRight":
          next = (current + 1) % all.length;
          break;
        case "ArrowLeft":
          next = (current - 1 + all.length) % all.length;
          break;
        case "Home":
          next = 0;
          break;
        case "End":
          next = all.length - 1;
          break;
        default:
          return;
      }
      event.preventDefault();
      event.stopPropagation();
      toolbarStop = next;
      applyRoving();
      all[next].focus();
    },
    true,
  );
  bar.addEventListener("focusin", (event) => {
    const index = items().indexOf(event.target as HTMLElement);
    if (index >= 0 && index !== toolbarStop) {
      toolbarStop = index;
      applyRoving();
    }
  });

  return {
    el: bar,
    render(settings) {
      switches.render(settings);
      replayButton.hidden = settings.viewMode === "3d";
    },
    updateReadout,
    applyRoving,
  };
}
