import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./Icon";
import {
  bindSidePanelResizer,
  SIDE_PANEL_DEFAULT_WIDTH,
  SIDE_PANEL_MAX_WIDTH,
  SIDE_PANEL_MIN_WIDTH,
  sidePanelClass,
  type SidePanelSide,
} from "../core/uiDomPanels";

export interface SidePanelProps {
  title: string;
  side?: SidePanelSide;
  /** Close button and Escape (while focus is inside) call this. */
  onClose?: () => void;
  resizable?: boolean;
  closeLabel?: string;
  /** Extra header controls, left of the close button. */
  actions?: ReactNode;
  footer?: ReactNode;
  className?: string;
  children?: ReactNode;
}

/** Inspector / navigation / audit / AI explain container. */
export function SidePanel({
  title,
  side = "right",
  onClose,
  resizable,
  closeLabel = "Close",
  actions,
  footer,
  className,
  children,
}: SidePanelProps) {
  const panelRef = useRef<HTMLElement>(null);
  const handleRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!resizable || !panelRef.current || !handleRef.current) return;
    return bindSidePanelResizer(handleRef.current, panelRef.current, { side });
  }, [resizable, side]);

  const base = sidePanelClass(side);
  return (
    <aside
      ref={panelRef}
      className={className ? `${base} ${className}` : base}
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key === "Escape" && onClose) {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      {resizable ? (
        <div
          ref={handleRef}
          className="ui-side-panel-resizer"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize panel"
          aria-valuemin={SIDE_PANEL_MIN_WIDTH}
          aria-valuemax={SIDE_PANEL_MAX_WIDTH}
          aria-valuenow={SIDE_PANEL_DEFAULT_WIDTH}
          tabIndex={0}
        />
      ) : null}
      <header className="ui-side-panel-header">
        <h2 className="ui-side-panel-title">{title}</h2>
        <div className="ui-side-panel-actions">
          {actions}
          <button
            type="button"
            className="ui-side-panel-close"
            aria-label={closeLabel}
            onClick={() => onClose?.()}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      </header>
      <div className="ui-side-panel-body">{children}</div>
      {footer ? <div className="ui-side-panel-footer">{footer}</div> : null}
    </aside>
  );
}
