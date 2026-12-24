import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEventHandler,
  type ReactNode,
  type RefObject,
} from "react";
import {
  attachTooltip,
  bindDismiss,
  showFloating,
  type FloatAnchor,
  type Placement,
} from "../core/uiDomOverlays";
import { activateExclusive } from "../core/exclusiveOverlay";

export interface PopoverProps {
  open: boolean;
  /** Element the popover hangs from. */
  anchorRef?: RefObject<HTMLElement | null>;
  /** Or a viewport point. */
  point?: { x: number; y: number };
  /** Escape and (unless `outsideClick` is false) an outside press call this. */
  onClose: () => void;
  placement?: Placement;
  offset?: number;
  /** Accessible name. */
  label?: string;
  role?: string;
  /** Close on a press outside. Default true. */
  outsideClick?: boolean;
  /** Join the one-at-a-time click-opened layers. Default true. */
  exclusive?: boolean;
  className?: string;
  onMouseEnter?: MouseEventHandler<HTMLDivElement>;
  onMouseLeave?: MouseEventHandler<HTMLDivElement>;
  children: ReactNode;
}

/** Anchored, non-modal panel in the top layer. */
export function Popover({
  open,
  anchorRef,
  point,
  onClose,
  placement = "bottom-start",
  offset,
  label,
  role = "dialog",
  outsideClick,
  exclusive = true,
  className,
  onMouseEnter,
  onMouseLeave,
  children,
}: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const el = ref.current;
    const anchor: FloatAnchor | null = point ?? anchorRef?.current ?? null;
    if (!open || !el || !anchor) return;
    const disposeFloat = showFloating(el, anchor, { placement, offset });
    const disposeDismiss = bindDismiss(el, {
      anchor: anchorRef?.current,
      outsideClick,
      onClose: () => closeRef.current(),
    });
    const disposeExclusive = exclusive
      ? activateExclusive({
          anchor,
          close: () => closeRef.current(),
          el,
        })
      : () => {};
    return () => {
      disposeExclusive();
      disposeDismiss();
      disposeFloat();
    };
  }, [open, anchorRef, point, placement, offset, outsideClick, exclusive]);

  if (!open) return null;
  return (
    <div
      ref={ref}
      className={className ? `ui-popover ${className}` : "ui-popover"}
      role={role}
      aria-label={label}
      popover="manual"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {children}
    </div>
  );
}

export interface HoverCardProps {
  /** Card content, rendered only while open. */
  content: ReactNode;
  /** The trigger. Wrapped in an inline span that receives hover and focus. */
  children: ReactNode;
  label?: string;
  placement?: Placement;
  openDelay?: number;
  closeDelay?: number;
}

/** Preview card (link, wikilink) opened by hovering or focusing its trigger. */
export function HoverCard({
  content,
  children,
  label,
  placement = "bottom-start",
  openDelay = 300,
  closeDelay = 150,
}: HoverCardProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const clear = useCallback(() => {
    if (timer.current !== undefined) clearTimeout(timer.current);
    timer.current = undefined;
  }, []);
  const schedule = useCallback(
    (next: boolean, delay: number) => {
      clear();
      timer.current = setTimeout(() => setOpen(next), delay);
    },
    [clear],
  );
  useEffect(() => clear, [clear]);

  return (
    <>
      <span
        ref={triggerRef}
        className="ui-hovercard-trigger"
        onMouseEnter={() => schedule(true, openDelay)}
        onMouseLeave={() => schedule(false, closeDelay)}
        onFocus={() => schedule(true, openDelay)}
        onBlur={() => schedule(false, closeDelay)}
      >
        {children}
      </span>
      <Popover
        open={open}
        anchorRef={triggerRef}
        onClose={() => {
          clear();
          setOpen(false);
        }}
        placement={placement}
        label={label}
        role="group"
        outsideClick={false}
        exclusive={false}
        className="ui-hovercard"
        onMouseEnter={clear}
        onMouseLeave={() => schedule(false, closeDelay)}
      >
        {content}
      </Popover>
    </>
  );
}

export interface TooltipProps {
  text: string;
  placement?: Placement;
  delay?: number;
  children: ReactNode;
}

/**
 * Tooltip for the wrapped control. Icon-only controls still need their own
 * `aria-label`; the tooltip is attached with `aria-describedby`.
 */
export function Tooltip({ text, placement, delay, children }: TooltipProps) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const handle = attachTooltip(el, text, { placement, delay });
    return handle.detach;
  }, [text, placement, delay]);
  return (
    <span ref={ref} className="ui-tooltip-anchor">
      {children}
    </span>
  );
}
