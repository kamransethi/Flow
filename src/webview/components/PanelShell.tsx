import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./Icon";
import type { MenuEntry } from "../core/uiDomOverlays";
import {
  OVERFLOW_TRIGGER_LABEL,
  type PanelShellHeaderSlot,
} from "../core/uiDomPanels";
import {
  attachPanelOverflow,
  type PanelOverflowDeclaration,
  type PanelOverflowHandle,
} from "../core/panelOverflow";
import { FILE_NAME_ITEM_ID } from "../core/panelOverflow";
import { fileNameRestatesTitle } from "../shared/panelTitle";
import { FlowStatusbar } from "./FlowStatusbar";

export interface PanelShellItem extends PanelOverflowDeclaration {
  slot: PanelShellHeaderSlot;
  content: ReactNode;
}

export interface PanelShellProps {
  title: string;
  /** Muted file name next to the title; dropped when it restates the title. */
  fileName?: string;
  /** Icon name for the panel's brand mark. */
  mark?: string;
  /** Small status pill next to the file name. */
  tag?: string;
  /** Accessible name of the panel. Defaults to `title`. */
  label?: string;
  /** Sidebar/outline toggle. */
  leading?: ReactNode;
  /** The panel's own main controls (page nav, find, search, mode). */
  primary?: ReactNode;
  zoom?: ReactNode;
  fit?: ReactNode;
  export?: ReactNode;
  help?: ReactNode;
  /** Cancel / Apply. The primary action goes last. */
  actions?: ReactNode;
  /** Declared measured-overflow items (ADR 0042). */
  items?: readonly PanelShellItem[];
  /** Entries of the "more actions" menu; no trigger when empty. */
  overflow?: readonly MenuEntry[];
  /** Show the overflow trigger/menu only when an action actually folded. */
  foldedOnlyMenu?: boolean;
  overflowLabel?: string;
  /** Loading / empty / error overlay, e.g. a PanelStatus. */
  status?: ReactNode;
  /** The canvas. */
  children?: ReactNode;
}

function Slot({
  name,
  className,
  children,
}: {
  name: string;
  className: string;
  children?: ReactNode;
}) {
  const empty = children == null || children === false;
  return (
    <div className={className} data-slot={name} hidden={empty}>
      {empty ? null : children}
    </div>
  );
}

const HEADER_SLOTS: readonly PanelShellHeaderSlot[] = [
  "leading",
  "title",
  "primary",
  "zoom",
  "fit",
  "export",
  "help",
  "overflow",
  "actions",
];

/**
 * One header for the Graph, PDF, BPMN, Drawing and Spreadsheet panels.
 * Slot order, left to right: leading, title, primary, zoom, fit, export, help,
 * overflow, actions; then body and the status overlay. See `uiDomPanels.ts`.
 */
export function PanelShell({
  title,
  fileName,
  mark,
  tag,
  label,
  leading,
  primary,
  zoom,
  fit,
  export: exportSlot,
  help,
  actions,
  items,
  overflow,
  foldedOnlyMenu,
  overflowLabel = OVERFLOW_TRIGGER_LABEL,
  status,
  children,
}: PanelShellProps) {
  const hasStatus = status != null && status !== false;
  const showFile =
    Boolean(fileName) && !fileNameRestatesTitle(title, fileName ?? "");
  const fileTitleText =
    fileName && !fileNameRestatesTitle(title, fileName)
      ? `${title} — ${fileName}`
      : title;
  const hasFoldable =
    !foldedOnlyMenu &&
    (items?.some((item) => item.tier !== "commit" && !item.hideInMenu) ??
      false);
  const hasOverflow = hasFoldable || (overflow?.length ?? 0) > 0;

  const headerRef = useRef<HTMLElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const triggerSlotRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<PanelOverflowHandle | null>(null);
  const declarationsRef = useRef<readonly PanelOverflowDeclaration[]>([]);
  const auxiliaryRef = useRef<readonly MenuEntry[]>([]);
  declarationsRef.current = (items ?? []).map(
    ({ content: _content, slot: _slot, ...decl }) => decl,
  );
  auxiliaryRef.current = overflow ?? [];
  const overflowLabelRef = useRef(overflowLabel);
  overflowLabelRef.current = overflowLabel;

  useEffect(() => {
    const header = headerRef.current;
    const trigger = triggerRef.current;
    const triggerSlot = triggerSlotRef.current;
    if (!header || !trigger || !triggerSlot) return;
    const controller = attachPanelOverflow({
      header,
      trigger,
      triggerSlot,
      foldedOnlyMenu,
      declarations: () => declarationsRef.current,
      auxiliary: () => auxiliaryRef.current,
      overflowLabel: overflowLabelRef.current,
    });
    controllerRef.current = controller;
    return () => {
      controller.destroy();
      controllerRef.current = null;
    };
  }, []);

  const itemSignature = (items ?? [])
    .map((item) => `${item.id}:${item.slot}:${item.tier}`)
    .join("|");
  useEffect(() => {
    controllerRef.current?.refresh();
  }, [title, fileName, mark, tag, itemSignature, overflow?.length]);

  const slotContent = (slot: PanelShellHeaderSlot): ReactNode => {
    if (slot === "title") {
      return (
        <>
          <span className="ui-panel-shell-mark" hidden={!mark}>
            {mark ? <Icon name={mark} size={16} /> : null}
          </span>
          <span className="ui-panel-shell-name" title={fileTitleText}>
            {title}
          </span>
          <span
            className="ui-overflow-item"
            data-overflow-item={showFile ? FILE_NAME_ITEM_ID : undefined}
            hidden={!showFile}
          >
            <span
              className="ui-panel-shell-file"
              hidden={!showFile}
              title={showFile ? fileName : undefined}
            >
              {showFile ? fileName : ""}
            </span>
          </span>
          <span className="ui-panel-shell-tag" hidden={!tag}>
            {tag}
          </span>
        </>
      );
    }
    if (slot === "overflow") {
      return (
        <button
          ref={triggerRef}
          type="button"
          className="ui-menu-trigger"
          aria-haspopup="menu"
          aria-expanded="false"
          aria-label={overflowLabel}
          hidden={!hasOverflow}
        >
          <Icon name="ellipsis" size={16} />
        </button>
      );
    }
    if (items) {
      const list = items.filter((item) => item.slot === slot);
      if (list.length === 0) return null;
      return list.map((item) => (
        <span
          key={item.id}
          className="ui-overflow-item"
          data-overflow-item={item.id}
        >
          {item.content}
        </span>
      ));
    }
    return null;
  };

  const legacy: Partial<Record<PanelShellHeaderSlot, ReactNode>> = {
    leading,
    primary,
    zoom,
    fit,
    export: exportSlot,
    help,
    actions,
  };

  const renderSlot = (slot: PanelShellHeaderSlot, className: string) => {
    const declared = items ? slotContent(slot) : null;
    const content =
      items && slot !== "title" && slot !== "overflow"
        ? declared
        : slot === "title" || slot === "overflow"
          ? slotContent(slot)
          : legacy[slot];
    const empty =
      slot === "overflow" ? !hasOverflow : content == null || content === false;
    return (
      <div
        key={slot}
        ref={slot === "overflow" ? triggerSlotRef : undefined}
        className={className}
        data-slot={slot}
        hidden={empty}
      >
        {empty && slot !== "overflow" ? null : content}
      </div>
    );
  };

  const classFor = (slot: PanelShellHeaderSlot) =>
    slot === "primary" || slot === "actions" || slot === "leading"
      ? `ui-panel-shell-${slot}`
      : slot === "overflow"
        ? "ui-panel-shell-overflow"
        : slot === "title"
          ? "ui-panel-shell-title"
          : "ui-panel-shell-group";

  return (
    <div
      className="ui-panel-shell"
      role="region"
      aria-label={label ?? title}
      data-status={String(hasStatus)}
      data-mark={mark}
      data-tag={tag}
    >
      <header ref={headerRef} className="ui-panel-shell-header">
        {HEADER_SLOTS.map((slot) => renderSlot(slot, classFor(slot)))}
      </header>
      <Slot name="body" className="ui-panel-shell-body">
        {children}
      </Slot>
      <Slot name="status" className="ui-panel-shell-status">
        {status}
      </Slot>
      <FlowStatusbar />
    </div>
  );
}
