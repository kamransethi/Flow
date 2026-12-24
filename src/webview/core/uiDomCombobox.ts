/**
 * DOM builder for the shared Combobox (typeahead): an input plus a listbox in a
 * floating popup. The React `Combobox` wraps this builder, so both render and
 * behave the same. Styles: `shared/ui/combobox.css`.
 *
 * The input keeps focus the whole time; the active option is announced through
 * `aria-activedescendant`.
 */

import {
  filterOptions,
  groupOptions,
  labelParts,
  moveActive,
  type ComboboxMoveKey,
  type ComboboxOption,
} from "./uiComboboxModel";
import { createSpinner } from "./uiDomButtons";
import {
  createEmptyState,
  createInlineError,
  createInput,
  type ControlSize,
} from "./uiDomFields";
import { bindDismiss, showFloating } from "./uiDomOverlays";
import { activateExclusive } from "./exclusiveOverlay";

export type { ComboboxOption } from "./uiComboboxModel";

export interface CreateComboboxOptions {
  /** Static options, filtered as the user types. Ignored when `loadOptions` is set. */
  options?: readonly ComboboxOption[];
  /**
   * Fetch options for the typed text. Results are shown as returned (the
   * server filters); matched text is still highlighted. Calls are debounced.
   */
  loadOptions?: (query: string) => Promise<readonly ComboboxOption[]>;
  /** Selected option value (or the typed text when `allowFreeText`). */
  value?: string;
  /** Accept text that matches no option as the value. */
  allowFreeText?: boolean;
  /** Show the list when the input gains focus. Default: only on click, typing or arrow keys. */
  openOnFocus?: boolean;
  onChange?: (value: string, option?: ComboboxOption) => void;
  onInputChange?: (text: string) => void;
  id?: string;
  name?: string;
  ariaLabel?: string;
  placeholder?: string;
  size?: ControlSize;
  className?: string;
  required?: boolean;
  invalid?: boolean;
  disabled?: boolean;
  /** Shown when nothing matches. Default "No matches". */
  emptyText?: string | (() => string);
  /**
   * Use this input instead of creating one, e.g. a `DialogSystem.openForm`
   * field. The combobox wraps it in place and keeps its id and listeners.
   */
  input?: HTMLInputElement;
  /** While false the list stays closed (e.g. a mode without suggestions). */
  isActive?: () => boolean;
  /** Shown while `loadOptions` is pending. Default "Loading…". */
  loadingText?: string;
  /** Delay before `loadOptions` runs for typed text. Default 150; 0 runs at once. */
  debounceMs?: number;
}

export interface ComboboxHandle {
  readonly root: HTMLElement;
  readonly input: HTMLInputElement;
  getValue(): string;
  /** Programmatic; does not call `onChange`. `label` is the text to show. */
  setValue(value: string, label?: string): void;
  setOptions(options: readonly ComboboxOption[]): void;
  setDisabled(disabled: boolean): void;
  open(): void;
  close(): void;
  /** Run `loadOptions` again for the current text. */
  reload(): void;
  destroy(): void;
}

let comboboxSeq = 0;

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

export function createCombobox(o: CreateComboboxOptions): ComboboxHandle {
  const uid = `ui-combobox-${++comboboxSeq}`;
  const root = el("div", `ui-combobox${o.className ? ` ${o.className}` : ""}`);
  const input =
    o.input ??
    createInput({
      id: o.id,
      name: o.name,
      ariaLabel: o.ariaLabel,
      placeholder: o.placeholder,
      size: o.size,
      required: o.required,
      invalid: o.invalid,
      disabled: o.disabled,
      autocomplete: "off",
      className: "ui-combobox-input",
    });
  if (o.input) {
    input.classList.add("ui-combobox-input");
    input.autocomplete = "off";
    input.replaceWith(root);
  }
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("aria-haspopup", "listbox");
  input.setAttribute("aria-controls", `${uid}-list`);
  input.dataset.fieldControl = "true";

  const popup = el("div", "ui-combobox-popup");
  popup.hidden = true;
  const list = el("div", "ui-combobox-list");
  list.id = `${uid}-list`;
  list.setAttribute("role", "listbox");
  if (o.ariaLabel) list.setAttribute("aria-label", o.ariaLabel);
  const status = el("div", "ui-combobox-status");
  popup.append(list, status);
  root.append(input, popup);

  let options: readonly ComboboxOption[] = o.options ?? [];
  let loaded: readonly ComboboxOption[] = [];
  let loadState: "idle" | "loading" | "error" = "idle";
  let loadError = "";
  let loadSeq = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let value = o.value ?? "";
  let selected: ComboboxOption | undefined;
  let query = "";
  let visible: ComboboxOption[] = [];
  let active = -1;
  let isOpen = false;
  let disposeFloat: (() => void) | undefined;
  let disposeDismiss: (() => void) | undefined;
  let disposeExclusive: (() => void) | undefined;
  let destroyed = false;

  const source = (): readonly ComboboxOption[] =>
    o.loadOptions ? loaded : options;

  const labelFor = (v: string): string =>
    (selected?.value === v ? selected : undefined)?.label ??
    [...options, ...loaded].find((x) => x.value === v)?.label ??
    v;

  function optionId(index: number): string {
    return `${uid}-opt-${index}`;
  }

  function setActive(next: number): void {
    active = next;
    list
      .querySelectorAll<HTMLElement>(".ui-combobox-option")
      .forEach((node, i) => {
        node.classList.toggle("ui-combobox-option-active", i === next);
      });
    if (next >= 0) {
      input.setAttribute("aria-activedescendant", optionId(next));
      list
        .querySelectorAll<HTMLElement>(".ui-combobox-option")
        [next]?.scrollIntoView?.({ block: "nearest" });
    } else {
      input.removeAttribute("aria-activedescendant");
    }
  }

  function renderOption(option: ComboboxOption, index: number): HTMLElement {
    const node = el("div", "ui-combobox-option");
    node.id = optionId(index);
    node.setAttribute("role", "option");
    node.setAttribute("aria-selected", String(option.value === value));
    if (option.disabled) {
      node.setAttribute("aria-disabled", "true");
      node.classList.add("ui-combobox-option-disabled");
    }
    if (option.value === value)
      node.classList.add("ui-combobox-option-selected");
    const label = el("span", "ui-combobox-option-label");
    for (const part of labelParts(option.label, query)) {
      if (part.match)
        label.appendChild(el("span", "ui-combobox-match", part.text));
      else label.append(part.text);
    }
    node.appendChild(label);
    if (option.badge) {
      const badge = el("span", "ui-combobox-option-badge", option.badge);
      if (option.badgeLabel)
        badge.setAttribute("aria-label", option.badgeLabel);
      node.appendChild(badge);
    }
    if (option.description) {
      node.appendChild(
        el("span", "ui-combobox-option-description", option.description),
      );
    }
    // Keep focus in the input so the caret and the dialog's focus trap stay put.
    node.addEventListener("mousedown", (e) => {
      e.preventDefault();
      if (!option.disabled) choose(option);
    });
    return node;
  }

  function render(): void {
    const filtered = o.loadOptions
      ? [...source()]
      : filterOptions(source(), query);
    const groups = groupOptions(filtered);
    visible = groups.flatMap((g) => g.options);
    list.replaceChildren();
    let index = 0;
    groups.forEach((g, gi) => {
      let container: HTMLElement = list;
      if (g.group) {
        const heading = el("div", "ui-combobox-group-label", g.group);
        heading.id = `${uid}-group-${gi}`;
        const groupEl = el("div", "ui-combobox-group");
        groupEl.setAttribute("role", "group");
        groupEl.setAttribute("aria-labelledby", heading.id);
        groupEl.appendChild(heading);
        list.appendChild(groupEl);
        container = groupEl;
      }
      for (const option of g.options)
        container.appendChild(renderOption(option, index++));
    });
    list.hidden = visible.length === 0;

    status.replaceChildren();
    if (loadState === "loading") {
      const row = el("div", "ui-combobox-loading");
      row.append(createSpinner({ size: "sm" }), o.loadingText ?? "Loading…");
      status.appendChild(row);
    } else if (loadState === "error") {
      status.appendChild(
        createInlineError({
          message: "Couldn't load options.",
          reason: loadError || undefined,
          onRetry: reload,
        }),
      );
    } else if (visible.length === 0) {
      status.appendChild(
        createEmptyState({
          title:
            (typeof o.emptyText === "function" ? o.emptyText() : o.emptyText) ??
            "No matches",
          description:
            o.allowFreeText && query.trim()
              ? "Press Enter to use what you typed."
              : undefined,
        }),
      );
    }
    status.hidden = status.childElementCount === 0;
    const first = visible.findIndex((x) => !x.disabled);
    setActive(query.trim() && first >= 0 ? first : -1);
  }

  function run(): void {
    const token = ++loadSeq;
    loadState = "loading";
    render();
    o.loadOptions!(query).then(
      (result) => {
        if (destroyed || token !== loadSeq) return;
        loaded = result;
        loadState = "idle";
        render();
      },
      (e: unknown) => {
        if (destroyed || token !== loadSeq) return;
        loadState = "error";
        loadError = e instanceof Error ? e.message : String(e);
        render();
      },
    );
  }

  function reload(): void {
    clearTimeout(timer);
    if (o.loadOptions) run();
    else render();
  }

  function scheduleLoad(): void {
    if (!o.loadOptions) {
      render();
      return;
    }
    clearTimeout(timer);
    const wait = o.debounceMs ?? 150;
    if (wait <= 0) run();
    else {
      timer = setTimeout(run, wait);
      loadSeq++;
    }
  }

  function open(): void {
    if (isOpen || input.disabled || destroyed) return;
    if (o.isActive && !o.isActive()) return;
    isOpen = true;
    popup.hidden = false;
    popup.style.width = `${input.getBoundingClientRect().width}px`;
    input.setAttribute("aria-expanded", "true");
    disposeFloat = showFloating(popup, input, { placement: "bottom-start" });
    disposeDismiss = bindDismiss(popup, { anchor: root, onClose: close });
    disposeExclusive = activateExclusive({ anchor: input, close, el: popup });
    reload();
  }

  function close(): void {
    if (!isOpen) return;
    isOpen = false;
    disposeExclusive?.();
    disposeExclusive = undefined;
    disposeFloat?.();
    disposeDismiss?.();
    disposeFloat = disposeDismiss = undefined;
    popup.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    clearTimeout(timer);
  }

  function choose(option: ComboboxOption): void {
    selected = option;
    value = option.value;
    input.value = option.label;
    query = "";
    close();
    o.onChange?.(value, option);
  }

  /** Commit what the input shows when focus leaves. */
  function settle(): void {
    const text = input.value;
    if (o.allowFreeText) {
      if (text !== value && text !== (selected?.label ?? labelFor(value))) {
        selected = undefined;
        value = text;
        o.onChange?.(value);
      }
    } else if (text.trim() === "") {
      if (value !== "") {
        selected = undefined;
        value = "";
        o.onChange?.("");
      }
    } else {
      input.value = labelFor(value);
    }
    query = "";
  }

  input.addEventListener("input", () => {
    query = input.value;
    o.onInputChange?.(query);
    if (!isOpen) open();
    else scheduleLoad();
  });
  input.addEventListener("click", () => open());
  input.addEventListener("focus", () => {
    if (o.openOnFocus) open();
  });
  input.addEventListener("blur", () => {
    close();
    settle();
  });
  input.addEventListener("keydown", (e) => {
    if (o.isActive && !o.isActive()) return;
    const key = e.key;
    if (key === "ArrowDown" || key === "ArrowUp") {
      e.preventDefault();
      if (!isOpen) open();
      setActive(moveActive(active, key as ComboboxMoveKey, visible));
    } else if ((key === "Home" || key === "End") && isOpen && active >= 0) {
      e.preventDefault();
      setActive(moveActive(active, key, visible));
    } else if (key === "Enter") {
      if (isOpen && active >= 0 && visible[active]) {
        e.preventDefault();
        e.stopPropagation();
        choose(visible[active]);
      } else if (isOpen && !o.allowFreeText) {
        e.preventDefault();
      } else if (o.allowFreeText) {
        close();
        settle();
      }
    } else if (key === "Tab") {
      close();
    }
  });

  if (value) {
    input.value = labelFor(value);
  }

  return {
    root,
    input,
    getValue: () => value,
    setValue(next, label) {
      value = next;
      selected = undefined;
      input.value = label ?? labelFor(next);
    },
    setOptions(next) {
      options = next;
      if (value && !input.matches(":focus")) input.value = labelFor(value);
      if (isOpen) render();
    },
    setDisabled(disabled) {
      input.disabled = disabled;
      if (disabled) close();
    },
    open,
    close,
    reload,
    destroy() {
      destroyed = true;
      close();
      clearTimeout(timer);
      root.remove();
    },
  };
}
