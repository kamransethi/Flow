/**
 * DOM builders for the shared checkbox, radio, switch, slider, segmented
 * control and tabs, for plain-DOM surfaces (editor dialogs, overlays). They
 * emit the same classes and attributes as the React components in
 * `components/`, because both read uiControlModel.ts; styles are
 * shared/ui/control.css and segmented.css.
 */
import {
  iconSizeForControl,
  nextHintId,
  type ControlSize,
} from "./uiButtonModel";
import { createIcon } from "./uiDomButtons";
import {
  disabledWiring,
  nextControlIndex,
  radioGroupClass,
  rovingIndex,
  segmentedClass,
  segmentedItemClass,
  sliderClass,
  sliderFillStyle,
  tabClass,
  tabsClass,
  toggleClass,
  type ChoiceOption,
  type ControlOrientation,
} from "./uiControlModel";

type SmallSize = Exclude<ControlSize, "lg">;

let controlSeq = 0;
const nextId = (prefix: string): string => `${prefix}-${++controlSeq}`;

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

interface ToggleBase {
  label?: string;
  hint?: string;
  size?: SmallSize;
  disabled?: boolean;
  /** Why the control is disabled; shown as a tooltip and implies `disabled`. */
  disabledReason?: string;
  id?: string;
  name?: string;
  ariaLabel?: string;
  className?: string;
}

function buildToggle(
  block: "checkbox" | "radio" | "switch",
  o: ToggleBase & { checked?: boolean; value?: string },
): { root: HTMLLabelElement; input: HTMLInputElement } {
  const disabled = o.disabled === true || !!o.disabledReason;
  const root = el(
    "label",
    toggleClass({
      block,
      size: o.size,
      disabled,
      extraClass: o.className,
    }),
  );
  const input = document.createElement("input");
  input.type = block === "radio" ? "radio" : "checkbox";
  input.className = "ui-toggle-input";
  if (block === "switch") input.setAttribute("role", "switch");
  if (o.id) input.id = o.id;
  if (o.name) input.name = o.name;
  if (o.value !== undefined) input.value = o.value;
  if (o.ariaLabel) input.setAttribute("aria-label", o.ariaLabel);
  input.checked = o.checked === true;
  input.disabled = disabled;

  if (block === "switch") {
    const control = el("span", "ui-switch-control");
    const track = el("span", "ui-switch-track");
    track.setAttribute("aria-hidden", "true");
    track.appendChild(el("span", "ui-switch-thumb"));
    control.append(input, track);
    root.appendChild(control);
  } else {
    root.appendChild(input);
  }

  const describedBy: string[] = [];
  if (o.label || o.hint) {
    const body = el("span", "ui-toggle-body");
    if (o.label) body.appendChild(el("span", "ui-toggle-label", o.label));
    if (o.hint) {
      const hintId = nextHintId("ui-toggle-hint");
      const hint = el("span", "ui-toggle-hint", o.hint);
      hint.id = hintId;
      describedBy.push(hintId);
      body.appendChild(hint);
    }
    root.appendChild(body);
  }
  const wiring = disabledWiring(disabled, o.disabledReason, nextHintId());
  if (wiring.hint) {
    root.title = wiring.title ?? "";
    const reason = el("span", "ui-toggle-reason", wiring.hint.text);
    reason.id = wiring.hint.id;
    reason.hidden = true;
    root.appendChild(reason);
    describedBy.push(wiring.hint.id);
  }
  if (describedBy.length)
    input.setAttribute("aria-describedby", describedBy.join(" "));
  return { root, input };
}

export interface CheckboxOptions extends ToggleBase {
  checked?: boolean;
  indeterminate?: boolean;
  onChange?: (checked: boolean) => void;
}

/** The returned label wraps the native input: `root.querySelector("input")`. */
export function createCheckbox(o: CheckboxOptions = {}): HTMLLabelElement {
  const { root, input } = buildToggle("checkbox", o);
  if (o.indeterminate) {
    input.indeterminate = true;
    input.dataset.indeterminate = "true";
    input.setAttribute("aria-checked", "mixed");
  }
  input.addEventListener("change", () => {
    input.indeterminate = false;
    delete input.dataset.indeterminate;
    input.removeAttribute("aria-checked");
    o.onChange?.(input.checked);
  });
  return root;
}

export interface RadioOptions extends ToggleBase {
  value: string;
  checked?: boolean;
  onChange?: (value: string) => void;
}

/** A single radio; give related radios the same `name`. Prefer `createRadioGroup`. */
export function createRadio(o: RadioOptions): HTMLLabelElement {
  const { root, input } = buildToggle("radio", o);
  input.addEventListener("change", () => {
    if (input.checked) o.onChange?.(o.value);
  });
  return root;
}

/** The native input inside a checkbox, radio or switch built here. */
export function toggleInput(root: HTMLElement): HTMLInputElement {
  const input = root.querySelector("input");
  if (!input) throw new Error("toggleInput: no input in control");
  return input;
}

export interface SwitchOptions extends ToggleBase {
  checked?: boolean;
  onChange?: (checked: boolean) => void;
}

export function createSwitch(o: SwitchOptions = {}): HTMLLabelElement {
  const { root, input } = buildToggle("switch", o);
  input.addEventListener("change", () => o.onChange?.(input.checked));
  return root;
}

export interface RadioGroupOptions {
  legend: string;
  options: ChoiceOption[];
  value: string;
  onChange?: (value: string) => void;
  name?: string;
  orientation?: ControlOrientation;
  size?: SmallSize;
  disabled?: boolean;
  disabledReason?: string;
  className?: string;
}

/** Returns a fieldset; read the selection from `querySelector("input:checked")`. */
export function createRadioGroup(o: RadioGroupOptions): HTMLFieldSetElement {
  const name = o.name ?? nextId("ui-radio");
  const root = el("fieldset", radioGroupClass(o.orientation, o.className));
  root.disabled = o.disabled === true;
  root.appendChild(el("legend", "ui-radio-legend", o.legend));
  const list = el("div", "ui-radio-options");
  const inputs: HTMLInputElement[] = [];
  for (const opt of o.options) {
    const { root: label, input } = buildToggle("radio", {
      label: opt.label,
      hint: opt.hint,
      size: o.size,
      disabled: opt.disabled || o.disabled,
      disabledReason: o.disabledReason,
      name,
      value: opt.value,
      checked: opt.value === o.value,
    });
    input.addEventListener("change", () => {
      if (input.checked) o.onChange?.(opt.value);
    });
    inputs.push(input);
    list.appendChild(label);
  }
  root.appendChild(list);
  root.addEventListener("keydown", (event) => {
    const current = inputs.findIndex((i) => i === event.target);
    if (current < 0) return;
    const next = nextControlIndex(
      event.key,
      current,
      inputs.map((i) => i.disabled),
      "both",
    );
    if (next === null) return;
    event.preventDefault();
    inputs[next].focus();
    if (!inputs[next].checked) {
      inputs[next].checked = true;
      inputs[next].dispatchEvent(new Event("change", { bubbles: true }));
    }
  });
  return root;
}

export interface SliderOptions {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange?: (value: number) => void;
  /** Text for the readout; defaults to the number. `null` hides the readout. */
  formatValue?: ((value: number) => string) | null;
  size?: SmallSize;
  disabled?: boolean;
  disabledReason?: string;
  id?: string;
  ariaLabel?: string;
  className?: string;
}

export function createSlider(o: SliderOptions): HTMLDivElement {
  const disabled = o.disabled === true || !!o.disabledReason;
  const root = el("div", sliderClass(o.size, o.className));
  const input = document.createElement("input");
  input.type = "range";
  input.className = "ui-slider-input";
  input.min = String(o.min);
  input.max = String(o.max);
  input.step = String(o.step ?? 1);
  input.value = String(o.value);
  input.disabled = disabled;
  if (o.id) input.id = o.id;
  if (o.ariaLabel) input.setAttribute("aria-label", o.ariaLabel);
  root.appendChild(input);

  const format = (v: number): string =>
    o.formatValue ? o.formatValue(v) : String(v);
  const output =
    o.formatValue === null ? null : el("output", "ui-slider-value");
  const sync = (): void => {
    const v = parseFloat(input.value);
    root.style.setProperty(
      "--ui-slider-fill",
      sliderFillStyle(v, o.min, o.max),
    );
    if (output) {
      output.textContent = format(v);
      input.setAttribute("aria-valuetext", output.textContent);
    }
  };
  if (output) root.appendChild(output);
  sync();
  input.addEventListener("input", () => {
    sync();
    o.onChange?.(parseFloat(input.value));
  });

  const wiring = disabledWiring(disabled, o.disabledReason, nextHintId());
  if (wiring.hint) {
    root.title = wiring.title ?? "";
    const reason = el("span", "ui-toggle-reason", wiring.hint.text);
    reason.id = wiring.hint.id;
    reason.hidden = true;
    root.appendChild(reason);
    input.setAttribute("aria-describedby", wiring.hint.id);
  }
  return root;
}

interface RovingGroup {
  items: HTMLButtonElement[];
  select: (index: number) => void;
}

/** Roving tabindex plus arrow/Home/End movement; selecting follows focus. */
function wireRoving(
  root: HTMLElement,
  group: RovingGroup,
  disabled: boolean[],
  orientation: ControlOrientation | "both",
): void {
  root.addEventListener("keydown", (event) => {
    const current = group.items.findIndex((i) => i === event.target);
    if (current < 0) return;
    const next = nextControlIndex(event.key, current, disabled, orientation);
    if (next === null) return;
    event.preventDefault();
    group.items[next].focus();
    group.select(next);
  });
  group.items.forEach((item, i) =>
    item.addEventListener("click", () => group.select(i)),
  );
}

export interface SegmentedControlOptions {
  label: string;
  options: ChoiceOption[];
  value: string;
  onChange?: (value: string) => void;
  size?: SmallSize;
  iconOnly?: boolean;
  disabled?: boolean;
  className?: string;
}

export function createSegmentedControl(
  o: SegmentedControlOptions,
): HTMLDivElement {
  const size = o.size ?? "md";
  const iconOnly = o.iconOnly === true;
  const root = el("div", segmentedClass(size, o.className));
  root.setAttribute("role", "radiogroup");
  root.setAttribute("aria-label", o.label);
  const off = o.options.map((x) => o.disabled === true || x.disabled === true);
  let selected = o.options.findIndex((x) => x.value === o.value);

  const items = o.options.map((opt, i) => {
    const btn = el("button", "");
    btn.type = "button";
    btn.setAttribute("role", "radio");
    btn.disabled = off[i];
    if (iconOnly) {
      btn.setAttribute("aria-label", opt.label);
      btn.title = opt.label;
    }
    if (opt.icon)
      btn.appendChild(createIcon(opt.icon, iconSizeForControl(size)));
    if (!iconOnly) btn.appendChild(el("span", "ui-segmented-label", opt.label));
    root.appendChild(btn);
    return btn;
  });

  const paint = (): void => {
    const stop = rovingIndex(selected, off);
    items.forEach((btn, i) => {
      btn.className = segmentedItemClass(i === selected, iconOnly);
      btn.setAttribute("aria-checked", String(i === selected));
      btn.tabIndex = i === stop ? 0 : -1;
    });
  };
  paint();
  wireRoving(
    root,
    {
      items,
      select: (i) => {
        if (i === selected) return;
        selected = i;
        paint();
        o.onChange?.(o.options[i].value);
      },
    },
    off,
    "both",
  );
  return root;
}

export interface TabsOptions {
  label: string;
  tabs: ChoiceOption[];
  value: string;
  onChange?: (value: string) => void;
  size?: SmallSize;
  /** Panel per tab value; only the selected one is shown. Omit when the page swaps content itself. */
  panels?: Record<string, HTMLElement>;
  className?: string;
}

export function createTabs(o: TabsOptions): HTMLDivElement {
  const size = o.size ?? "md";
  const base = nextId("ui-tabs");
  const root = el("div", o.className ?? "");
  const list = el("div", tabsClass(size));
  list.setAttribute("role", "tablist");
  list.setAttribute("aria-label", o.label);
  root.appendChild(list);
  const off = o.tabs.map((t) => t.disabled === true);
  let selected = o.tabs.findIndex((t) => t.value === o.value);

  const items = o.tabs.map((tab, i) => {
    const btn = el("button", "");
    btn.type = "button";
    btn.setAttribute("role", "tab");
    btn.id = `${base}-tab-${tab.value}`;
    btn.disabled = off[i];
    if (tab.icon)
      btn.appendChild(createIcon(tab.icon, iconSizeForControl(size)));
    btn.appendChild(el("span", "ui-tab-label", tab.label));
    list.appendChild(btn);
    return btn;
  });

  const panels = o.tabs.map((tab) => {
    const panel = o.panels?.[tab.value];
    if (!panel) return null;
    panel.classList.add("ui-tab-panel");
    panel.setAttribute("role", "tabpanel");
    panel.id = `${base}-panel-${tab.value}`;
    panel.setAttribute("aria-labelledby", `${base}-tab-${tab.value}`);
    panel.tabIndex = 0;
    root.appendChild(panel);
    return panel;
  });

  const paint = (): void => {
    const stop = rovingIndex(selected, off);
    items.forEach((btn, i) => {
      btn.className = tabClass(i === selected);
      btn.setAttribute("aria-selected", String(i === selected));
      btn.tabIndex = i === stop ? 0 : -1;
      const panel = panels[i];
      if (panel) {
        panel.hidden = i !== selected;
        if (i === selected) btn.setAttribute("aria-controls", panel.id);
        else btn.removeAttribute("aria-controls");
      }
    });
  };
  paint();
  wireRoving(
    list,
    {
      items,
      select: (i) => {
        if (i === selected) return;
        selected = i;
        paint();
        o.onChange?.(o.tabs[i].value);
      },
    },
    off,
    "horizontal",
  );
  return root as HTMLDivElement;
}
