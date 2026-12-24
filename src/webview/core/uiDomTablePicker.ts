/**
 * Grid-hover table picker (UX review 6.9, E-18; spec 127 L7): an 8 × 8 grid in
 * the shared popover. Hover or the arrow keys pick columns × rows, click or
 * Enter inserts, Escape or an outside press cancels, and "Custom size…" at the
 * bottom hands over to the dialog for bigger tables. Styled by
 * `shared/ui/table-picker.css`; the size logic is `tablePickerModel.ts`.
 */

import {
  DEFAULT_TABLE_SIZE,
  TABLE_PICKER_GRID,
  describeTableSize,
  formatTableSize,
  isCellInSize,
  tableSizeFromKey,
  type TableSize,
} from "./tablePickerModel";
import { createPopover, type FloatAnchor } from "./uiDomOverlays";

export interface OpenTablePickerOptions {
  anchor: FloatAnchor;
  /** Size lit when the picker opens. Defaults to `DEFAULT_TABLE_SIZE`. */
  initial?: TableSize;
  /** A size was chosen; the picker is already closed. */
  onInsert: (size: TableSize) => void;
  /** "Custom size…" was chosen; the picker is already closed. */
  onCustomSize: () => void;
  /** Closed without a choice (Escape, outside press, Tab out). */
  onCancel?: () => void;
}

export interface TablePickerHandle {
  el: HTMLElement;
  readonly size: TableSize;
  /** Moves focus back to the lit corner cell. */
  focus: () => void;
  /** Closes without a choice; `onCancel` runs. */
  close: () => void;
}

const CELL_SELECTOR = ".ui-table-picker-cell";

export function openTablePicker(
  opts: OpenTablePickerOptions,
): TablePickerHandle {
  let size: TableSize = { ...(opts.initial ?? DEFAULT_TABLE_SIZE) };
  let settled = false;

  const popover = createPopover({
    anchor: opts.anchor,
    label: "Insert table",
    className: "ui-table-picker",
    placement: "bottom-start",
    onClose: () => {
      if (settled) return;
      settled = true;
      popover.el.remove();
      opts.onCancel?.();
    },
  });
  const { el } = popover;

  const grid = document.createElement("div");
  grid.className = "ui-table-picker-grid";
  grid.setAttribute("role", "grid");
  grid.setAttribute("aria-label", "Table size");

  const cells: HTMLElement[][] = [];
  for (let r = 1; r <= TABLE_PICKER_GRID; r++) {
    const row = document.createElement("div");
    row.className = "ui-table-picker-row";
    row.setAttribute("role", "row");
    const rowCells: HTMLElement[] = [];
    for (let c = 1; c <= TABLE_PICKER_GRID; c++) {
      const cell = document.createElement("div");
      cell.className = "ui-table-picker-cell";
      cell.setAttribute("role", "gridcell");
      cell.dataset.row = String(r);
      cell.dataset.col = String(c);
      cell.tabIndex = -1;
      cell.setAttribute("aria-label", describeTableSize({ rows: r, cols: c }));
      row.append(cell);
      rowCells.push(cell);
    }
    grid.append(row);
    cells.push(rowCells);
  }

  const readout = document.createElement("div");
  readout.className = "ui-table-picker-readout";
  readout.setAttribute("aria-live", "polite");

  const separator = document.createElement("div");
  separator.className = "ui-menu-separator";
  separator.setAttribute("role", "separator");

  const custom = document.createElement("button");
  custom.type = "button";
  custom.className = "ui-menu-item ui-table-picker-custom";
  custom.textContent = "Custom size\u2026";

  el.append(grid, readout, separator, custom);

  const cellAt = (s: TableSize) => cells[s.rows - 1][s.cols - 1];

  function render(): void {
    for (const rowCells of cells) {
      for (const cell of rowCells) {
        const r = Number(cell.dataset.row);
        const c = Number(cell.dataset.col);
        const corner = r === size.rows && c === size.cols;
        cell.classList.toggle("is-on", isCellInSize(r, c, size));
        cell.setAttribute("aria-selected", corner ? "true" : "false");
        cell.tabIndex = corner ? 0 : -1;
      }
    }
    readout.textContent = formatTableSize(size);
  }

  function setSize(next: TableSize, focus: boolean): void {
    size = next;
    render();
    if (focus) cellAt(size).focus();
  }

  function settle(then: () => void): void {
    if (settled) return;
    settled = true;
    popover.destroy();
    then();
  }

  const insert = () => {
    const chosen = { ...size };
    settle(() => opts.onInsert(chosen));
  };

  const sizeOf = (target: EventTarget | null): TableSize | null => {
    const cell =
      target instanceof Element
        ? target.closest<HTMLElement>(CELL_SELECTOR)
        : null;
    return cell
      ? { rows: Number(cell.dataset.row), cols: Number(cell.dataset.col) }
      : null;
  };

  // mousemove, not mouseover: the picker opens under the pointer, and the
  // browser then reports a hover without the pointer moving, which would
  // replace the default size before the user touched anything.
  grid.addEventListener("mousemove", (e) => {
    const hovered = sizeOf(e.target);
    if (hovered) setSize(hovered, false);
  });
  grid.addEventListener("click", (e) => {
    const clicked = sizeOf(e.target);
    if (!clicked) return;
    size = clicked;
    insert();
  });
  grid.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      insert();
      return;
    }
    const next = tableSizeFromKey(size, e.key);
    if (!next) return;
    e.preventDefault();
    setSize(next, true);
  });
  custom.addEventListener("click", () => settle(opts.onCustomSize));
  // Tabbing out of the picker closes it, like a menu.
  el.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const leaving = e.shiftKey
      ? grid.contains(e.target as Node)
      : e.target === custom;
    if (leaving) popover.destroy();
  });

  render();
  popover.open();
  cellAt(size).focus();

  return {
    el,
    get size() {
      return { ...size };
    },
    focus: () => {
      if (!settled) cellAt(size).focus();
    },
    close: () => popover.destroy(),
  };
}
