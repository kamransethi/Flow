/**
 * The graph toolbar's two segmented controls: Links | Folders (spec 171) and
 * 2D | 3D. Each is rebuilt only when its value changed from outside (restore,
 * reset), so a click on the control keeps focus.
 */
import { createSegmentedControl } from "../core/uiDomControls";
import type { GraphViewSettings } from "./graphSettings";

type SwitchKey = "structure" | "viewMode";

const SWITCHES: Record<
  SwitchKey,
  { id: string; label: string; options: { value: string; label: string }[] }
> = {
  structure: {
    id: "graphStructure",
    label: "Graph shows: links between notes, or folders",
    options: [
      { value: "links", label: "Links" },
      { value: "folders", label: "Folders" },
    ],
  },
  viewMode: {
    id: "graphViewMode",
    label: "Graph view: 2D or 3D",
    options: [
      { value: "2d", label: "2D" },
      { value: "3d", label: "3D" },
    ],
  },
};

export interface GraphViewSwitches {
  structure: HTMLElement;
  viewMode: HTMLElement;
  render(settings: GraphViewSettings): void;
}

export function createGraphViewSwitches(
  /** The caller normalises the value (`normalizeGraphSettings`). */
  onChange: (key: SwitchKey, value: string) => void,
): GraphViewSwitches {
  const rendered: Partial<Record<SwitchKey, string>> = {};
  const slot = (key: SwitchKey): HTMLElement => {
    const el = document.createElement("div");
    el.className = "graph-view-mode";
    el.id = SWITCHES[key].id;
    return el;
  };
  const slots = { structure: slot("structure"), viewMode: slot("viewMode") };

  const renderOne = (key: SwitchKey, value: string): void => {
    if (rendered[key] === value) return;
    rendered[key] = value;
    slots[key].replaceChildren(
      createSegmentedControl({
        label: SWITCHES[key].label,
        size: "sm",
        value,
        options: SWITCHES[key].options,
        onChange: (next) => {
          rendered[key] = next;
          onChange(key, next);
        },
      }),
    );
  };

  return {
    ...slots,
    render(settings) {
      renderOne("structure", settings.structure);
      renderOne("viewMode", settings.viewMode);
    },
  };
}
