import type { ReactNode } from "react";
import { MenuButton } from "./Menu";
import { Icon } from "./Icon";
import type { MenuEntry } from "../core/uiDomOverlays";
import { OVERFLOW_TRIGGER_LABEL } from "../core/uiDomPanels";
import { FlowStatusbar } from "./FlowStatusbar";

export interface PanelShellProps {
  title: string;
  /** Muted file name next to the title. */
  fileName?: string;
  /** Icon name for the panel's brand mark. */
  mark?: string;
  // shortcut: the tag pill keeps its phase-1 labels until spec 182's real state model reuses it; remove the API if still unused then.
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
  /** Entries of the "more actions" menu; no trigger when empty. */
  overflow?: readonly MenuEntry[];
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
  overflow,
  overflowLabel = OVERFLOW_TRIGGER_LABEL,
  status,
  children,
}: PanelShellProps) {
  const hasStatus = status != null && status !== false;
  return (
    <div
      className="ui-panel-shell"
      role="region"
      aria-label={label ?? title}
      data-status={String(hasStatus)}
      data-mark={mark}
      data-tag={tag}
    >
      <header className="ui-panel-shell-header">
        <Slot name="leading" className="ui-panel-shell-leading">
          {leading}
        </Slot>
        <div className="ui-panel-shell-title" data-slot="title">
          <span className="ui-panel-shell-mark" hidden={!mark}>
            {mark ? <Icon name={mark} size={16} /> : null}
          </span>
          <span className="ui-panel-shell-name">{title}</span>
          <span
            className="ui-panel-shell-file"
            hidden={!fileName}
            title={fileName}
          >
            {fileName}
          </span>
          <span className="ui-panel-shell-tag" hidden={!tag}>
            {tag}
          </span>
        </div>
        <Slot name="primary" className="ui-panel-shell-primary">
          {primary}
        </Slot>
        <Slot name="zoom" className="ui-panel-shell-group">
          {zoom}
        </Slot>
        <Slot name="fit" className="ui-panel-shell-group">
          {fit}
        </Slot>
        <Slot name="export" className="ui-panel-shell-group">
          {exportSlot}
        </Slot>
        <Slot name="help" className="ui-panel-shell-group">
          {help}
        </Slot>
        <Slot name="overflow" className="ui-panel-shell-overflow">
          {overflow?.length ? (
            <MenuButton label={overflowLabel} items={overflow} />
          ) : null}
        </Slot>
        <Slot name="actions" className="ui-panel-shell-actions">
          {actions}
        </Slot>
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
