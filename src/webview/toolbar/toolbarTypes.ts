import type { MenuEntry, Placement } from "../core/uiDomOverlays";

/** A value that is read on every render, so the toolbar can follow editor state. */
export type Dynamic<T> = T | (() => T);

export function resolveDynamic<T>(value: Dynamic<T>): T {
  return typeof value === "function" ? (value as () => T)() : value;
}

interface ToolbarItemBase {
  /** Stable key; also added as a `toolbar-item-<id>` class for tests. */
  id: string;
  /** Accessible name and tooltip. Take it from the command registry when one exists. */
  label: Dynamic<string>;
  /** Tooltip text when it differs from the label (Copy link names its long press). */
  tooltip?: Dynamic<string>;
  /** Codicon or gap-icon name. */
  icon?: Dynamic<string>;
  /** Show the label next to the icon. Icon-only otherwise. */
  showLabel?: boolean;
  className?: string;
  /**
   * Overflow stage 2 (spec 124 FR-003): 1 hides first. `null` or absent never
   * hides. Dynamic because Table ▾ never hides while the cursor is in a table.
   */
  hideRank?: Dynamic<number | null>;
  /** Overflow stage 1: the label drops before anything hides, 1 first. */
  labelRank?: number;
}

export interface ToolbarButtonItem extends ToolbarItemBase {
  type: "button";
  /** Formatted shortcut, appended to the tooltip. */
  shortcut?: string;
  run: () => void;
  isActive?: () => boolean;
  isEnabled?: () => boolean;
  /** Pressed styling without toggle semantics (Save while dirty). */
  isHighlighted?: () => boolean;
  /** Said in the tooltip while the button is disabled. */
  disabledReason?: Dynamic<string>;
  /** Red text and icon: the button deletes something. */
  danger?: boolean;
  /** Runs after a long press (600 ms); the click that follows is swallowed. */
  longPress?: () => void;
}

export interface ToolbarMenuItem extends ToolbarItemBase {
  type: "menu";
  entries: Dynamic<MenuEntry[]>;
  isActive?: () => boolean;
  isEnabled?: () => boolean;
  placement?: Placement;
}

/** A trigger that opens a surface of its own (the block menu). */
export interface ToolbarPopupItem extends ToolbarItemBase {
  type: "popup";
  /** Opens the surface anchored to the trigger; call `onClose` when it closes. */
  open: (
    anchor: HTMLElement,
    onClose: () => void,
  ) => { close: () => void } | void;
  /** What the item is called in the » menu. */
  overflowLabel?: string;
}

export interface ToolbarAction {
  id: string;
  /** Said on hover; spell out what the action touches ("Delete current row"). */
  label: string;
  icon: string;
  danger?: boolean;
  /** False renders the button disabled; `disabledReason` says why. */
  isEnabled?: () => boolean;
  disabledReason?: string;
  run: () => void;
}

/** A trigger that opens a row of icon buttons (table rows and columns). */
export interface ToolbarActionsItem extends ToolbarItemBase {
  type: "actions";
  actions: Dynamic<ToolbarAction[]>;
}

/** The text colour picker. */
export interface ToolbarColorItem extends ToolbarItemBase {
  type: "color";
  /** This picker answers the `format.colour` command (main toolbar only). */
  commandTarget?: boolean;
}

export type ToolbarItem =
  | ToolbarButtonItem
  | ToolbarMenuItem
  | ToolbarPopupItem
  | ToolbarActionsItem
  | ToolbarColorItem;

export type ToolbarGroupId =
  // Main toolbar, left to right.
  | "file"
  | "history"
  | "paragraph"
  | "format"
  | "blocks"
  | "insert"
  | "askAi"
  | "view"
  // Selection bars.
  | "turnInto"
  | "clipboard"
  | "table"
  | "image"
  | "imageActions";

export interface ToolbarGroupConfig {
  id: ToolbarGroupId;
  /** Names the group in the » menu and for assistive technology. */
  label: string;
  /** Short caption drawn under the group on the ribbon; defaults to label. */
  caption?: string;
  items: ToolbarItem[];
}
