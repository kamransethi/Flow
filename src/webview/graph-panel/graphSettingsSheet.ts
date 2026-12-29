/**
 * The collapsible "Graph settings" side sheet (spec 125, P-05/P-09/P-10):
 * Filters, Groups and Display, with the layout forces under an "Advanced"
 * disclosure. Built from the shared controls (SidePanel, Checkbox, Slider,
 * Select, Combobox, Button, IconButton), so it looks like every other Flow
 * panel. Every edit calls `onChange` with the next settings; graphWebview.ts
 * applies them to the canvas and saves them per workspace.
 */
import type {
  GraphGroupSetting,
  GraphLabelMode,
  GraphViewSettings,
} from "./graphSettings";
import {
  defaultGraphSettings,
  GRAPH_LABEL_MODES,
  GRAPH_SETTING_RANGES,
  MAX_GRAPH_GROUPS,
  nextGroupColorIndex,
  type SettingRange,
} from "./graphSettings";
import { GRAPH_PALETTE_NAMES } from "./foam/lib/palette";
import { createSidePanel } from "../core/uiDomPanels";
import { createButton, createIconButton } from "../core/uiDomButtons";
import {
  createCheckbox,
  createSegmentedControl,
  createSlider,
} from "../core/uiDomControls";
import { createField, createSelect } from "../core/uiDomFields";
import { createCombobox, type ComboboxHandle } from "../core/uiDomCombobox";

type MatchProperty = GraphGroupSetting["match"]["property"];

export interface GraphSheetStats {
  /** Node counts before filtering: tag, attachment, image, placeholder (missing notes). */
  typeCounts: Record<string, number>;
  /** Matching nodes per group id. */
  groupCounts: Record<string, number>;
}

export interface GraphSettingsSheetOptions {
  settings: GraphViewSettings;
  /** Resolved palette colours, slot order (for group swatches). */
  paletteColors: () => readonly string[];
  onChange: (next: GraphViewSettings) => void;
  onClose: () => void;
  previewMatchCount: (property: MatchProperty, value: string) => number;
  valueOptions: (property: MatchProperty) => string[];
}

export interface GraphSettingsSheetHandle {
  el: HTMLElement;
  /** Replace the settings (restore from host, reset) and rebuild the controls. */
  setSettings: (settings: GraphViewSettings) => void;
  /** Track a change made outside the sheet (view mode, open state) without rebuilding. */
  sync: (settings: GraphViewSettings) => void;
  setStats: (stats: GraphSheetStats) => void;
}

const MATCH_LABELS: Record<MatchProperty, string> = {
  type: "Type",
  path: "Path",
  tag: "Tag",
  title: "Title",
};

const MATCH_HINTS: Record<MatchProperty, string> = {
  type: "Exact type, or /regex/",
  path: "Part of the path, or /regex/",
  tag: "Exact tag, or /regex/",
  title: "Part of the title, or /regex/",
};

type ShowKey = keyof GraphViewSettings["show"];

const FILTERS: ReadonlyArray<{ key: ShowKey; label: string; type: string }> = [
  { key: "tags", label: "Show tags", type: "tag" },
  { key: "attachments", label: "Show attachments", type: "attachment" },
  { key: "images", label: "Show images", type: "image" },
  // One category since spec 130: unresolved wikilinks and broken links.
  { key: "missingNotes", label: "Show missing notes", type: "placeholder" },
];

const times = (v: number): string => `${v.toFixed(1)}\u00d7`;
const steps = (v: number): string => `${v} ${v === 1 ? "step" : "steps"}`;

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

let sheetSeq = 0;

export function createGraphSettingsSheet(
  opts: GraphSettingsSheetOptions,
): GraphSettingsSheetHandle {
  const uid = `graph-sheet-${++sheetSeq}`;
  let current = opts.settings;
  let stats: GraphSheetStats = {
    typeCounts: {},
    groupCounts: {},
  };
  const filterLabels = new Map<ShowKey, HTMLElement>();
  let groupList: HTMLElement | null = null;

  const commit = (next: GraphViewSettings): void => {
    current = next;
    opts.onChange(next);
  };
  const patch = <K extends keyof GraphViewSettings>(
    key: K,
    value: Partial<GraphViewSettings[K]>,
  ): void => {
    const base = current[key];
    commit({
      ...current,
      [key]:
        typeof base === "object" && !Array.isArray(base)
          ? { ...base, ...value }
          : value,
    });
  };

  const sheet = createSidePanel({
    title: "Graph settings",
    side: "right",
    closeLabel: "Close graph settings",
    onClose: () => opts.onClose(),
  });
  sheet.el.classList.add("graph-sheet");
  sheet.el.id = `${uid}`;

  function section(title: string, ...children: Node[]): HTMLElement {
    const root = el("section", "graph-sheet-section");
    const headingId = `${uid}-${title.toLowerCase().replace(/\W+/g, "-")}`;
    const heading = el("h3", "graph-sheet-heading", title);
    heading.id = headingId;
    root.setAttribute("aria-labelledby", headingId);
    root.append(heading, ...children);
    return root;
  }

  function slider(
    label: string,
    value: number,
    range: SettingRange,
    format: (v: number) => string,
    onChange: (v: number) => void,
  ): HTMLElement {
    const control = createSlider({
      value,
      ...range,
      size: "sm",
      formatValue: format,
      onChange,
    });
    const input = control.querySelector("input");
    if (input) input.dataset.fieldControl = "";
    const field = createField({ label, control });
    field.classList.add("graph-sheet-field");
    return field;
  }

  function checkbox(
    label: string,
    checked: boolean,
    onChange: (v: boolean) => void,
  ): HTMLLabelElement {
    return createCheckbox({ label, checked, size: "sm", onChange });
  }

  function select(
    label: string,
    value: string,
    options: { value: string; label: string }[],
    onChange: (v: string) => void,
  ): HTMLElement {
    const control = createSelect({ value, options, size: "sm" });
    control.addEventListener("change", () => onChange(control.value));
    const field = createField({ label, control });
    field.classList.add("graph-sheet-field");
    return field;
  }

  const LABEL_MODE_TEXT: Record<GraphLabelMode, string> = {
    hover: "Hover",
    zoom: "Zoom",
    always: "Always",
  };

  /** Hover | Zoom | Always: one label strategy for 2D and 3D (spec 143). */
  function labelModes(): HTMLElement {
    const control = createSegmentedControl({
      label: "Labels",
      size: "sm",
      value: current.labels,
      options: GRAPH_LABEL_MODES.map((value) => ({
        value,
        label: LABEL_MODE_TEXT[value],
      })),
      onChange: (value) => {
        const labels = GRAPH_LABEL_MODES.find((m) => m === value);
        if (labels) commit({ ...current, labels });
      },
    });
    const field = createField({ label: "Labels", control });
    field.classList.add("graph-sheet-field");
    return field;
  }

  function countLabel(text: string, count: number): string {
    return `${text} (${count.toLocaleString("en-US")})`;
  }

  function filterCount(type: string): number {
    return stats.typeCounts[type] ?? 0;
  }

  function buildFilters(): HTMLElement {
    filterLabels.clear();
    const rows = FILTERS.map(({ key, label, type }) => {
      const box = checkbox(
        countLabel(label, filterCount(type)),
        current.show[key],
        (v) => patch("show", { [key]: v }),
      );
      const text = box.querySelector<HTMLElement>(".ui-toggle-label");
      if (text) filterLabels.set(key, text);
      return box;
    });
    const depth = slider(
      "Steps from the selection",
      current.display.localDepth,
      GRAPH_SETTING_RANGES.localDepth,
      steps,
      (v) => patch("display", { localDepth: v }),
    );
    depth.hidden = !current.display.localGraph;
    const local = checkbox(
      "Only show notes near the selection",
      current.display.localGraph,
      (v) => {
        depth.hidden = !v;
        patch("display", { localGraph: v });
      },
    );
    return section("Filters", ...rows, local, depth);
  }

  function swatch(group: GraphGroupSetting, index: number): HTMLElement {
    const btn = el("button", "graph-swatch-button");
    btn.type = "button";
    const dot = el("span", "graph-swatch");
    btn.append(dot);
    let slot = 0;
    const paint = (colorIndex: number): void => {
      const colors = opts.paletteColors();
      slot = colorIndex % Math.max(colors.length, 1);
      const name = GRAPH_PALETTE_NAMES[slot] ?? `Colour ${slot + 1}`;
      btn.setAttribute(
        "aria-label",
        `Change colour of ${group.label} (now ${name})`,
      );
      btn.title = `Colour: ${name}. Click for the next colour.`;
      // A resolved graph palette token value, not a literal.
      dot.style.backgroundColor = colors[slot] ?? "";
    };
    paint(group.colorIndex);
    btn.addEventListener("click", () => {
      const next = (slot + 1) % Math.max(opts.paletteColors().length, 1);
      updateGroup(index, { colorIndex: next });
      paint(next);
    });
    return btn;
  }

  function updateGroup(index: number, change: Partial<GraphGroupSetting>) {
    commit({
      ...current,
      groups: current.groups.map((g, i) =>
        i === index ? { ...g, ...change } : g,
      ),
    });
  }

  function renderGroups(): void {
    if (!groupList) return;
    groupList.replaceChildren(
      ...current.groups.map((group, index) => {
        const row = el("div", "graph-group-row");
        const box = checkbox(
          countLabel(group.label, stats.groupCounts[group.id] ?? 0),
          group.enabled,
          (v) => updateGroup(index, { enabled: v }),
        );
        box.classList.add("graph-group-toggle");
        const remove = createIconButton({
          icon: "trash",
          label: `Remove group ${group.label}`,
          size: "sm",
          danger: true,
          onClick: () => {
            commit({
              ...current,
              groups: current.groups.filter((_, i) => i !== index),
            });
            renderGroups();
          },
        });
        row.append(swatch(group, index), box, remove);
        return row;
      }),
    );
  }

  function buildAddGroup(): HTMLElement {
    const wrap = el("div", "graph-group-add");
    let property: MatchProperty = "path";
    let value = "";
    let combo: ComboboxHandle | null = null;

    const preview = el("span", "graph-group-preview");
    preview.setAttribute("aria-live", "polite");
    const refreshPreview = (): void => {
      const n = value ? opts.previewMatchCount(property, value) : 0;
      preview.textContent = value
        ? `${n.toLocaleString("en-US")} ${n === 1 ? "node matches" : "nodes match"}`
        : "";
    };

    const openButton = createButton({
      label: "Add group",
      variant: "ghost",
      size: "sm",
      iconStart: "add",
      ...(current.groups.length >= MAX_GRAPH_GROUPS
        ? { disabledReason: `You can have up to ${MAX_GRAPH_GROUPS} groups.` }
        : {}),
      onClick: () => showForm(true),
    });

    const form = el("div", "graph-group-form");
    form.hidden = true;
    const propertySelect = createSelect({
      value: property,
      size: "sm",
      ariaLabel: "Match by",
      options: (Object.keys(MATCH_LABELS) as MatchProperty[]).map((p) => ({
        value: p,
        label: MATCH_LABELS[p],
      })),
    });

    const buildCombo = (): void => {
      combo?.destroy();
      combo = createCombobox({
        options: opts.valueOptions(property).map((v) => ({
          value: v,
          label: v,
        })),
        allowFreeText: true,
        size: "sm",
        ariaLabel: "Match value",
        placeholder: MATCH_HINTS[property],
        emptyText: "Type any value",
        onInputChange: (text) => {
          value = text.trim();
          refreshPreview();
        },
        onChange: (v) => {
          value = v.trim();
          refreshPreview();
        },
      });
      combo.input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && value) {
          e.preventDefault();
          add();
        }
      });
      comboSlot.replaceChildren(combo.root);
    };
    const comboSlot = el("div", "graph-group-value");
    propertySelect.addEventListener("change", () => {
      property = propertySelect.value as MatchProperty;
      buildCombo();
      refreshPreview();
    });

    const add = (): void => {
      if (!value) return;
      const group: GraphGroupSetting = {
        id: `group-${Date.now().toString(36)}-${current.groups.length}`,
        label: `${MATCH_LABELS[property]}: ${value}`,
        colorIndex: nextGroupColorIndex(
          current.groups,
          opts.paletteColors().length,
        ),
        enabled: true,
        match: { property, value },
      };
      commit({ ...current, groups: [...current.groups, group] });
      renderGroups();
      showForm(false);
    };

    const actions = el("div", "graph-group-form-actions");
    actions.append(
      preview,
      createButton({
        label: "Cancel",
        variant: "ghost",
        size: "sm",
        onClick: () => showForm(false),
      }),
      createButton({
        label: "Add",
        variant: "primary",
        size: "sm",
        onClick: () => add(),
      }),
    );
    const matchRow = el("div", "graph-group-form-row");
    matchRow.append(propertySelect, comboSlot);
    form.append(matchRow, actions);

    function showForm(open: boolean): void {
      form.hidden = !open;
      openButton.hidden = open;
      if (open) {
        value = "";
        buildCombo();
        refreshPreview();
        combo?.input.focus();
      } else {
        openButton.focus();
      }
    }

    wrap.append(openButton, form);
    return wrap;
  }

  function buildGroups(): HTMLElement {
    const colorBy = select(
      "Color by",
      current.colorBy,
      [
        { value: "none", label: "Nothing" },
        { value: "directory", label: "Folder" },
        { value: "type", label: "Type" },
      ],
      (v) => commit({ ...current, colorBy: v as GraphViewSettings["colorBy"] }),
    );
    groupList = el("div", "graph-group-list");
    renderGroups();
    return section("Groups", colorBy, groupList, buildAddGroup());
  }

  function buildDisplay(): HTMLElement {
    const r = GRAPH_SETTING_RANGES;
    const d = current.display;
    return section(
      "Display",
      labelModes(),
      slider("Label size", d.labelSize, r.labelSize, times, (v) =>
        patch("display", { labelSize: v }),
      ),
      slider(
        "Show labels from zoom",
        d.labelFade,
        r.labelFade,
        (v) => (v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1)),
        (v) => patch("display", { labelFade: v }),
      ),
      slider("Node size", d.nodeSize, r.nodeSize, times, (v) =>
        patch("display", { nodeSize: v }),
      ),
      slider("Link width", d.linkWidth, r.linkWidth, times, (v) =>
        patch("display", { linkWidth: v }),
      ),
      select(
        "Link spark flow",
        d.linkFlow,
        [
          { value: "forward", label: "Toward the linked note" },
          { value: "reverse", label: "Toward the linking note" },
          { value: "off", label: "Off" },
        ],
        (v) =>
          patch("display", {
            linkFlow: v as GraphViewSettings["display"]["linkFlow"],
          }),
      ),
      slider(
        "Highlight neighbours",
        d.neighborDepth,
        r.neighborDepth,
        steps,
        (v) => patch("display", { neighborDepth: v }),
      ),
      checkbox("Center on the selected note", d.centerOnSelect, (v) =>
        patch("display", { centerOnSelect: v }),
      ),
      checkbox("Zoom in on the selected note", d.zoomOnSelect, (v) =>
        patch("display", { zoomOnSelect: v }),
      ),
      checkbox("Reduced motion", d.reducedMotion, (v) =>
        patch("display", { reducedMotion: v }),
      ),
      checkbox("Auto-orbit in 3D overview", current.autoOrbit, (v) =>
        commit({ ...current, autoOrbit: v }),
      ),
    );
  }

  function buildAdvanced(): HTMLElement {
    const r = GRAPH_SETTING_RANGES;
    const f = current.forces;
    const regionId = `${uid}-advanced`;
    const body = el("div", "graph-sheet-advanced-body");
    body.id = regionId;
    body.hidden = !current.advancedOpen;
    body.append(
      el("h4", "graph-sheet-subheading", "Layout forces"),
      slider(
        "Node spacing",
        f.spacing,
        r.spacing,
        (v) => v.toFixed(1),
        (v) => patch("forces", { spacing: v }),
      ),
      slider("Push apart", f.repel, r.repel, String, (v) =>
        patch("forces", { repel: v }),
      ),
      slider("Link length", f.linkDistance, r.linkDistance, String, (v) =>
        patch("forces", { linkDistance: v }),
      ),
      slider(
        "Momentum",
        f.damping,
        r.damping,
        (v) => v.toFixed(2),
        (v) => patch("forces", { damping: v }),
      ),
    );
    const toggle = createButton({
      label: "Advanced",
      variant: "ghost",
      size: "sm",
      iconStart: current.advancedOpen ? "chevron-down" : "chevron-right",
      extraClass: "graph-sheet-disclosure",
      onClick: () => {
        const open = body.hidden;
        commit({ ...current, advancedOpen: open });
        rebuild();
        sheet.el
          .querySelector<HTMLButtonElement>(".graph-sheet-disclosure")
          ?.focus();
      },
    });
    toggle.setAttribute("aria-expanded", String(current.advancedOpen));
    toggle.setAttribute("aria-controls", regionId);
    const wrap = el("section", "graph-sheet-section graph-sheet-advanced");
    wrap.append(toggle, body);
    return wrap;
  }

  function buildFooter(): HTMLElement {
    const footer = el("div", "graph-sheet-footer");
    footer.append(
      createButton({
        label: "Reset to defaults",
        variant: "ghost",
        size: "sm",
        iconStart: "discard",
        onClick: () => {
          const d = defaultGraphSettings();
          commit({
            ...d,
            viewMode: current.viewMode,
            sheetOpen: current.sheetOpen,
          });
          rebuild();
        },
      }),
    );
    return footer;
  }

  function rebuild(): void {
    sheet.body.replaceChildren(
      buildFilters(),
      buildGroups(),
      buildDisplay(),
      buildAdvanced(),
      buildFooter(),
    );
  }

  rebuild();

  return {
    el: sheet.el,
    setSettings: (settings) => {
      current = settings;
      rebuild();
    },
    sync: (settings) => {
      current = settings;
    },
    setStats: (next) => {
      const groupsChanged =
        JSON.stringify(next.groupCounts) !== JSON.stringify(stats.groupCounts);
      stats = next;
      for (const { key, label, type } of FILTERS) {
        const text = filterLabels.get(key);
        if (text) text.textContent = countLabel(label, filterCount(type));
      }
      if (groupsChanged) renderGroups();
    },
  };
}
