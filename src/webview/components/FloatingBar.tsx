import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import {
  floatingBarClass,
  handleToolbarKeydown,
  type FloatingBarPosition,
} from "../core/uiDomPanels";
import { showFloating, type Placement } from "../core/uiDomOverlays";

export interface FloatingBarProps {
  /** Accessible name of the toolbar. */
  label: string;
  /** `inline` leaves placement to the parent or to `anchorRef`/`point`. */
  position?: FloatingBarPosition;
  /** Hang the bar next to this element (selection bar). */
  anchorRef?: RefObject<HTMLElement | null>;
  /** Or at a viewport point. */
  point?: { x: number; y: number };
  placement?: Placement;
  className?: string;
  children: ReactNode;
}

/** Container for selection, find and presentation controls. */
export function FloatingBar({
  label,
  position = "inline",
  anchorRef,
  point,
  placement = "top",
  className,
  children,
}: FloatingBarProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    const anchor = point ?? anchorRef?.current ?? null;
    if (!el || !anchor) return;
    return showFloating(el, anchor, { placement });
  }, [anchorRef, point, placement]);

  const base = floatingBarClass(position);
  return (
    <div
      ref={ref}
      className={className ? `${base} ${className}` : base}
      role="toolbar"
      aria-label={label}
      onKeyDown={(e) => handleToolbarKeydown(e.currentTarget, e.nativeEvent)}
    >
      {children}
    </div>
  );
}
