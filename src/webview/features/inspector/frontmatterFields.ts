/** Front matter fields for the Properties tab. */

import * as yaml from "js-yaml";
import { emitExtensionEvent } from "../../core/extensionEventBus";
import { createChip } from "../../core/uiDomButtons";
import { createInlineError, createInput } from "../../core/uiDomFields";
import { openMenu, type MenuEntry } from "../../core/uiDomOverlays";
import { SUGGESTED_STATUSES, getStatusStyle } from "../../utils/statusStyles";
import {
  getCategoryStyle,
  showCategoryDropdown,
} from "../../utils/categoryStyles";
import { createFrontmatterIconButton } from "../../utils/frontmatterIcon";

// Core keys are stored lowercase in YAML and shown with these labels.
const CORE_KEYS = ["status", "icon", "title", "description", "category"];

const DISPLAY_LABELS: Record<string, string> = {
  status: "Status",
  icon: "Icon",
  title: "Title",
  description: "Description",
  category: "Category",
};

const MULTILINE_PREVIEW_LENGTH = 60;

function notifyPropertyChange(key: string, value: unknown): void {
  emitExtensionEvent("flowPropertyChange", { key, value });
}

function createRow(key: string): { row: HTMLElement; label: HTMLElement } {
  const row = document.createElement("div");
  row.className = "inspector-prop-row";
  const label = document.createElement("span");
  label.className = "inspector-prop-label";
  label.textContent = DISPLAY_LABELS[key] ?? key;
  row.append(label);
  return { row, label };
}

function createPill(
  placeholder: string,
  styleFor: (value: string) => { bg: string; color: string },
): { pill: HTMLButtonElement; render: (value: string) => void } {
  const pill = document.createElement("button");
  pill.type = "button";
  pill.className = "inspector-pill";
  const render = (value: string): void => {
    pill.textContent = value || placeholder;
    if (value) {
      const style = styleFor(value);
      pill.style.background = style.bg;
      pill.style.color = style.color;
    } else {
      pill.style.background = "";
      pill.style.color = "";
    }
  };
  return { pill, render };
}

function buildStatusField(currentValue: string): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.className = "inspector-pill-wrap";
  const { pill, render } = createPill("Set status", getStatusStyle);
  render(currentValue);
  let value = currentValue;

  pill.setAttribute("aria-haspopup", "menu");
  pill.addEventListener("click", () => {
    const entries: MenuEntry[] = SUGGESTED_STATUSES.map((status) => ({
      type: "radio",
      group: "status",
      label: status,
      checked: status === value,
      onSelect: () => {
        value = status;
        render(status);
        notifyPropertyChange("Status", status);
      },
    }));
    openMenu(pill, entries, { placement: "bottom-start", label: "Status" });
  });
  wrapper.append(pill);
  return wrapper;
}

function buildCategoryField(currentValue: string): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.className = "inspector-pill-wrap";
  const { pill, render } = createPill("Set category", getCategoryStyle);
  render(currentValue);

  pill.addEventListener("click", (event) => {
    event.stopPropagation();
    showCategoryDropdown(wrapper, (name) => {
      render(name);
      notifyPropertyChange("category", name);
    });
  });
  wrapper.append(pill);
  return wrapper;
}

function coerceScalarInput(input: string, original: unknown): unknown {
  if (typeof original === "number") {
    const parsed = Number(input);
    return input.trim() !== "" && Number.isFinite(parsed) ? parsed : input;
  }
  if (typeof original === "boolean") {
    const trimmed = input.trim().toLowerCase();
    if (trimmed === "true") return true;
    if (trimmed === "false") return false;
    return input;
  }
  return input;
}

function renderField(
  parent: HTMLElement,
  key: string,
  value: string,
  isMultiLine: boolean,
  originalValue?: unknown,
): void {
  const { row, label } = createRow(key);

  if (isMultiLine) {
    const readOnly = document.createElement("span");
    readOnly.className = "inspector-prop-readonly";
    readOnly.textContent =
      value.slice(0, MULTILINE_PREVIEW_LENGTH) +
      (value.length > MULTILINE_PREVIEW_LENGTH ? "\u2026" : "");
    readOnly.title = "Multi-line field. Edit it in the source.";
    row.append(readOnly);
  } else if (key === "status") {
    row.append(buildStatusField(value));
  } else if (key === "category") {
    row.append(buildCategoryField(value));
  } else if (key === "icon") {
    row.append(
      createFrontmatterIconButton(value, {
        className: "prop-icon-btn",
        placeholder: "\u2026",
      }),
    );
  } else {
    const input = createInput({
      size: "sm",
      value,
      className: "inspector-prop-input",
      ariaLabel: label.textContent ?? key,
    });
    input.addEventListener("change", () =>
      notifyPropertyChange(key, coerceScalarInput(input.value, originalValue)),
    );
    row.append(input);
  }
  parent.append(row);
}

function renderArrayField(
  parent: HTMLElement,
  key: string,
  items: unknown[],
): void {
  const { row } = createRow(key);
  const chipWrap = document.createElement("div");
  chipWrap.className = "inspector-chip-wrap";
  const current = [...items];

  const notify = (): void => notifyPropertyChange(key, [...current]);

  const rebuild = (): void => {
    chipWrap.replaceChildren();
    current.forEach((item, index) => {
      const chip = createChip({
        label: String(item),
        size: "sm",
        onRemove: () => {
          current.splice(index, 1);
          rebuild();
          notify();
        },
      });
      // Keep the input focused so removing a chip does not also commit it.
      chip
        .querySelector(".ui-chip-remove")
        ?.addEventListener("mousedown", (event) => event.preventDefault());
      chipWrap.append(chip);
    });

    const input = createInput({
      size: "sm",
      placeholder: "Add tag",
      ariaLabel: `Add ${DISPLAY_LABELS[key] ?? key}`,
      className: "inspector-chip-input",
    });
    const commit = (): void => {
      const tag = input.value.replace(/,$/, "").trim();
      if (!tag) return;
      current.push(tag);
      input.value = "";
      rebuild();
      notify();
    };
    input.addEventListener("keydown", (event: KeyboardEvent) => {
      if (event.key === "Enter" || event.key === ",") {
        event.preventDefault();
        commit();
      }
    });
    input.addEventListener("blur", commit);
    chipWrap.append(input);
  };

  rebuild();
  row.append(chipWrap);
  parent.append(row);
}

function scalarText(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return value !== undefined && value !== null ? String(value) : "";
}

/** Replace `container`'s fields with the ones described by `rawYaml`. */
export function renderFrontmatterFields(
  container: HTMLElement,
  rawYaml: string | null,
): void {
  container.replaceChildren();

  let parsed: Record<string, unknown> = {};
  if (rawYaml) {
    try {
      const loaded = yaml.load(rawYaml);
      if (loaded && typeof loaded === "object") {
        parsed = loaded as Record<string, unknown>;
      }
    } catch (error) {
      container.append(
        createInlineError({
          message: "Could not read the front matter",
          reason:
            error instanceof Error ? error.message.split("\n")[0] : undefined,
          hint: "Fix the YAML in the source.",
        }),
      );
      return;
    }
  }

  const actualKeyByLower = new Map<string, string>();
  for (const key of Object.keys(parsed)) {
    actualKeyByLower.set(key.toLowerCase(), key);
  }

  const coreKeys = new Set(CORE_KEYS);
  const rendered = new Set<string>();

  for (const coreKey of CORE_KEYS) {
    const actualKey = actualKeyByLower.get(coreKey);
    // Written under the lowercase key so edits always use the canonical form.
    renderField(
      container,
      coreKey,
      actualKey !== undefined ? scalarText(parsed[actualKey]) : "",
      false,
      actualKey !== undefined ? parsed[actualKey] : undefined,
    );
    if (actualKey !== undefined) rendered.add(actualKey);
  }

  for (const actualKey of Object.keys(parsed)) {
    if (rendered.has(actualKey) || coreKeys.has(actualKey.toLowerCase())) {
      continue;
    }
    const value = parsed[actualKey];
    if (Array.isArray(value)) {
      renderArrayField(container, actualKey, value);
    } else {
      renderField(
        container,
        actualKey,
        scalarText(value),
        typeof value === "string" && value.includes("\n"),
        value,
      );
    }
  }
}
