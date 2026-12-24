import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { Icon } from "./Icon";
import {
  bindDismiss,
  handleMenuKeydown,
  menuItemClass,
  menuItemRole,
  MENU_ITEM_SELECTOR,
  orderMenuEntries,
  showFloating,
  type FloatAnchor,
  type MenuEntry,
  type MenuItemEntry,
  type Placement,
} from "../core/uiDomOverlays";
import { activateExclusive } from "../core/exclusiveOverlay";

interface MenuContextValue {
  close: () => void;
}

const MenuContext = createContext<MenuContextValue>({ close: () => {} });

export interface MenuProps {
  /** Data-driven entries; danger items are moved last behind a separator. */
  items?: readonly MenuEntry[];
  /** Hand-written MenuItem/MenuSeparator/MenuLabel children, rendered after `items`. */
  children?: ReactNode;
  /** Accessible name. */
  label?: string;
  /** Render nothing while false. Default true. */
  open?: boolean;
  /** Float next to this element. Without an anchor the menu renders inline. */
  anchorRef?: RefObject<HTMLElement | null>;
  /** Float at a viewport point (context menus). */
  point?: { x: number; y: number };
  placement?: Placement;
  /** Escape, outside press, Tab and item selection all call this. */
  onClose?: () => void;
  /** Skip the danger-last reordering of `items`. */
  keepOrder?: boolean;
  className?: string;
}

function entryToElement(entry: MenuEntry, key: number): ReactNode {
  if (entry.type === "separator") return <MenuSeparator key={key} />;
  if (entry.type === "label")
    return <MenuLabel key={key}>{entry.label}</MenuLabel>;
  return (
    <MenuItem
      key={entry.id ?? key}
      id={entry.id}
      type={entry.type}
      icon={entry.icon}
      swatch={entry.swatch}
      shortcut={entry.shortcut}
      danger={entry.danger}
      disabled={entry.disabled}
      disabledReason={entry.disabledReason}
      checked={entry.checked}
      keepOpen={entry.keepOpen}
      onSelect={entry.onSelect ? () => entry.onSelect?.(entry) : undefined}
    >
      {entry.label}
    </MenuItem>
  );
}

export function Menu({
  items,
  children,
  label,
  open = true,
  anchorRef,
  point,
  placement = "bottom-start",
  onClose,
  keepOrder,
  className,
}: MenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const floating = !!anchorRef || !!point;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    const disposers: Array<() => void> = [];
    if (floating) {
      const anchor: FloatAnchor | null = point ?? anchorRef?.current ?? null;
      if (anchor) disposers.push(showFloating(el, anchor, { placement }));
      disposers.push(
        bindDismiss(el, {
          anchor: anchorRef?.current,
          onClose: () => closeRef.current?.(),
        }),
      );
      disposers.push(
        activateExclusive({
          anchor,
          close: () => closeRef.current?.(),
          el,
        }),
      );
    }
    if (floating) el.querySelector<HTMLElement>(MENU_ITEM_SELECTOR)?.focus();
    return () => {
      for (const d of disposers) d();
    };
  }, [open, floating, anchorRef, point, placement]);

  if (!open) return null;
  const list = items ? (keepOrder ? [...items] : orderMenuEntries(items)) : [];
  const classes = [
    "ui-menu",
    floating ? "ui-menu-floating" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <MenuContext.Provider value={{ close: () => onClose?.() }}>
      <div
        ref={ref}
        className={classes}
        role="menu"
        aria-label={label}
        onKeyDown={(e) => {
          if (e.key === "Tab") onClose?.();
          else handleMenuKeydown(e.currentTarget, e.nativeEvent);
        }}
      >
        {list.map(entryToElement)}
        {children}
      </div>
    </MenuContext.Provider>
  );
}

export interface MenuItemProps {
  id?: string;
  type?: MenuItemEntry["type"];
  /** Codicon name without the `codicon-` prefix. */
  icon?: string;
  /** Optional colour swatch shown before the label. */
  swatch?: MenuItemEntry["swatch"];
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  /** Tooltip explaining why the item is disabled. */
  disabledReason?: string;
  /** Required for `checkbox` and `radio`. */
  checked?: boolean;
  keepOpen?: boolean;
  onSelect?: () => void;
  children: ReactNode;
}

export function MenuItem({
  id,
  type = "item",
  icon,
  swatch,
  shortcut,
  danger,
  disabled,
  disabledReason,
  checked,
  keepOpen,
  onSelect,
  children,
}: MenuItemProps) {
  const { close } = useContext(MenuContext);
  const checkable = type !== "item";
  return (
    <button
      type="button"
      className={menuItemClass({ type, label: "", danger })}
      role={menuItemRole(type)}
      tabIndex={-1}
      aria-checked={checkable ? !!checked : undefined}
      aria-disabled={disabled ? true : undefined}
      title={disabled ? disabledReason : undefined}
      data-id={id}
      onClick={() => {
        if (disabled) return;
        onSelect?.();
        if (!keepOpen) close();
      }}
    >
      {checkable ? (
        <Icon name="check" size={16} className="ui-menu-icon" />
      ) : icon ? (
        <Icon name={icon} size={16} className="ui-menu-icon" />
      ) : null}
      {swatch ? (
        <span
          className="ui-menu-swatch"
          aria-hidden="true"
          style={{ background: swatch.fill, borderColor: swatch.stroke }}
        />
      ) : null}
      <span className="ui-menu-text">{children}</span>
      {shortcut ? <MenuShortcut>{shortcut}</MenuShortcut> : null}
    </button>
  );
}

export function MenuSeparator() {
  return <div className="ui-menu-separator" role="separator" />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return (
    <div className="ui-menu-label" role="presentation">
      {children}
    </div>
  );
}

export function MenuShortcut({ children }: { children: ReactNode }) {
  return <span className="ui-menu-shortcut">{children}</span>;
}

export interface MenuButtonProps {
  /** Accessible name of the trigger. */
  label: string;
  /** Codicon name for the trigger. Default `ellipsis`. */
  icon?: string;
  items: readonly MenuEntry[];
  placement?: Placement;
  className?: string;
}

/** An icon trigger that opens a floating Menu below it. */
export function MenuButton({
  label,
  icon = "ellipsis",
  items,
  placement = "bottom-end",
  className,
}: MenuButtonProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (wasOpen.current && !open) ref.current?.focus();
    wasOpen.current = open;
  }, [open]);

  return (
    <>
      <button
        ref={ref}
        type="button"
        className={
          className ? `ui-menu-trigger ${className}` : "ui-menu-trigger"
        }
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name={icon} size={16} />
      </button>
      <Menu
        open={open}
        items={items}
        label={label}
        anchorRef={ref}
        placement={placement}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
