import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { Icon } from "../../components/Icon";
import { Menu } from "../../components/Menu";
import { Popover } from "../../components/Popover";
import { onExtensionEvent } from "../../core/extensionEventBus";
import type { Placement } from "../../core/uiDomOverlays";
import {
  TEXT_COLOR_OPTIONS,
  applyTextColor,
  getEditorTextColor,
  getPreferredTextColor,
  normalizeColor,
  setPreferredTextColor,
  textColorCssValue,
  textColorOptionValue,
} from "../../utils/textColor";
import { useToolbarContext } from "../ToolbarContext";
import { createLongPress } from "../../utils/longPress";
import { onColourPickerRequest } from "../../core/builtinCommands";
import { restoreEditorSelection } from "../toolbarCommands";
import {
  resolveDynamic,
  type ToolbarActionsItem,
  type ToolbarButtonItem,
  type ToolbarColorItem,
  type ToolbarGroupConfig,
  type ToolbarItem,
  type ToolbarMenuItem,
  type ToolbarPopupItem,
} from "../toolbarTypes";
import { ToolbarControl } from "./ToolbarControl";

/** Closes the open menu on `toolbar:close-all` and hands focus back after Escape. */
function useMenuState() {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useEffect(
    () => onExtensionEvent("toolbar:close-all", () => setOpen(false)),
    [],
  );

  useEffect(() => {
    if (wasOpen.current && !open) {
      const active = document.activeElement;
      // A chosen command moves focus to the editor; only Escape and outside
      // presses leave it on <body>.
      if (!active || active === document.body) triggerRef.current?.focus();
    }
    wasOpen.current = open;
  }, [open]);

  return { open, setOpen, triggerRef };
}

function ButtonView({ item }: { item: ToolbarButtonItem }) {
  const enabled = item.isEnabled ? item.isEnabled() : true;
  const active = item.isActive?.() || item.isHighlighted?.();
  const onLongPress = item.longPress;
  const longPress = useMemo(
    () => (onLongPress ? createLongPress(onLongPress) : null),
    [onLongPress],
  );
  useEffect(() => () => longPress?.cancel(), [longPress]);
  return (
    <ToolbarControl
      id={item.id}
      label={resolveDynamic(item.label)}
      tooltip={item.tooltip ? resolveDynamic(item.tooltip) : undefined}
      icon={resolveDynamic(item.icon)}
      showLabel={item.showLabel}
      shortcut={item.shortcut}
      danger={item.danger}
      active={active}
      toggle={item.isActive !== undefined}
      disabled={!enabled}
      disabledReason={
        item.disabledReason ? resolveDynamic(item.disabledReason) : undefined
      }
      className={item.className}
      onPointerDown={longPress ? () => longPress.start() : undefined}
      onPointerUp={longPress ? () => longPress.cancel() : undefined}
      onPointerLeave={longPress ? () => longPress.cancel() : undefined}
      onClick={() => {
        // The click that ends a long press must not copy a second time.
        if (longPress?.consumeFired()) return;
        item.run();
      }}
    />
  );
}

function MenuView({ item }: { item: ToolbarMenuItem }) {
  const { open, setOpen, triggerRef } = useMenuState();
  const label = resolveDynamic(item.label);
  const enabled = item.isEnabled ? item.isEnabled() : true;
  return (
    <>
      <ToolbarControl
        id={item.id}
        label={label}
        tooltip={item.tooltip ? resolveDynamic(item.tooltip) : undefined}
        icon={resolveDynamic(item.icon)}
        showLabel={item.showLabel}
        active={item.isActive?.()}
        disabled={!enabled}
        caret
        expanded={open}
        className={item.className}
        buttonRef={triggerRef}
        onClick={() => setOpen((o) => !o)}
      />
      <Menu
        open={open}
        items={open ? resolveDynamic(item.entries) : []}
        label={label}
        anchorRef={triggerRef}
        placement={item.placement}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

function PopupView({ item }: { item: ToolbarPopupItem }) {
  const [open, setOpen] = useState(false);
  const handle = useRef<{ close: () => void } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(
    () =>
      onExtensionEvent("toolbar:close-all", () => {
        handle.current?.close();
        setOpen(false);
      }),
    [],
  );

  return (
    <ToolbarControl
      id={item.id}
      label={resolveDynamic(item.label)}
      icon={resolveDynamic(item.icon)}
      showLabel={item.showLabel}
      caret
      expanded={open}
      className={item.className}
      buttonRef={triggerRef}
      onClick={() => {
        const anchor = triggerRef.current;
        if (!anchor) return;
        // Set first: a popup that toggles shut calls onClose before returning.
        setOpen(true);
        handle.current = item.open(anchor, () => setOpen(false)) ?? null;
      }}
    />
  );
}

function ActionsView({ item }: { item: ToolbarActionsItem }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  useEffect(
    () => onExtensionEvent("toolbar:close-all", () => setOpen(false)),
    [],
  );
  const label = resolveDynamic(item.label);
  return (
    <>
      <ToolbarControl
        id={item.id}
        label={label}
        icon={resolveDynamic(item.icon)}
        showLabel={item.showLabel}
        caret
        expanded={open}
        buttonRef={triggerRef}
        onClick={() => setOpen((o) => !o)}
      />
      <Popover
        open={open}
        anchorRef={triggerRef}
        onClose={() => setOpen(false)}
        label={label}
        role="toolbar"
        className="toolbar-actions-popover"
      >
        {resolveDynamic(item.actions).map((action) => (
          <ToolbarControl
            key={action.id}
            id={action.id}
            label={action.label}
            icon={action.icon}
            danger={action.danger}
            disabled={action.isEnabled ? !action.isEnabled() : undefined}
            disabledReason={action.disabledReason}
            onClick={() => {
              setOpen(false);
              action.run();
            }}
          />
        ))}
      </Popover>
    </>
  );
}

/** Text colour swatches; Highlight is its own toolbar button. */
export function ColourPopover({
  label,
  open,
  setOpen,
  anchorRef,
  placement = "bottom-start",
}: {
  label: string;
  open: boolean;
  setOpen: (open: boolean) => void;
  anchorRef: RefObject<HTMLElement | null>;
  placement?: Placement;
}) {
  const { editor } = useToolbarContext();
  const current = textColorOptionValue(getEditorTextColor(editor));
  const preferred = textColorOptionValue(getPreferredTextColor());

  return (
    <Popover
      open={open}
      anchorRef={anchorRef}
      onClose={() => setOpen(false)}
      label={label}
      className="toolbar-color-menu"
      placement={placement}
    >
      <div className="toolbar-color-grid">
        {TEXT_COLOR_OPTIONS.map((option) => {
          const value = normalizeColor(option.value);
          const selected = (current || preferred) === value;
          return (
            <button
              key={option.value || "default"}
              type="button"
              className="toolbar-color-swatch"
              title={option.label}
              aria-label={option.label}
              aria-pressed={selected}
              style={
                option.name
                  ? { background: `var(--text-color-${option.name})` }
                  : undefined
              }
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                restoreEditorSelection(editor);
                applyTextColor(editor, option.value);
                setPreferredTextColor(option.value);
                setOpen(false);
              }}
            >
              {option.value ? null : <Icon name="circle-slash" size={14} />}
            </button>
          );
        })}
      </div>
    </Popover>
  );
}

function ColourView({ item }: { item: ToolbarColorItem }) {
  const { editor } = useToolbarContext();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  useEffect(
    () => onExtensionEvent("toolbar:close-all", () => setOpen(false)),
    [],
  );
  useEffect(
    () =>
      item.commandTarget
        ? onColourPickerRequest(() => setOpen(true))
        : undefined,
    [item.commandTarget],
  );
  const label = resolveDynamic(item.label);
  const swatch = textColorCssValue(
    getEditorTextColor(editor) || getPreferredTextColor(),
  );
  return (
    <>
      <ToolbarControl
        id={item.id}
        label={label}
        icon={resolveDynamic(item.icon)}
        showLabel={item.showLabel}
        active={Boolean(normalizeColor(getEditorTextColor(editor)))}
        caret
        expanded={open}
        buttonRef={triggerRef}
        adornment={
          <span
            className="toolbar-color-underline"
            style={{ backgroundColor: swatch }}
          />
        }
        onClick={() => setOpen((o) => !o)}
      />
      <ColourPopover
        label={label}
        open={open}
        setOpen={setOpen}
        anchorRef={triggerRef}
      />
    </>
  );
}

function ToolbarItemView({ item }: { item: ToolbarItem }) {
  switch (item.type) {
    case "button":
      return <ButtonView item={item} />;
    case "menu":
      return <MenuView item={item} />;
    case "popup":
      return <PopupView item={item} />;
    case "actions":
      return <ActionsView item={item} />;
    case "color":
      return <ColourView item={item} />;
  }
}

export function ToolbarGroupView({
  group,
  showCaption = false,
  children,
}: {
  group: ToolbarGroupConfig;
  /** Draw the group caption under the items (main ribbon only). */
  showCaption?: boolean;
  /** Rendered after the items (the ⋯ menu at the end of the right cluster). */
  children?: ReactNode;
}) {
  return (
    <div
      className={`toolbar-group toolbar-group-${group.id}${
        showCaption ? " toolbar-group-captioned" : ""
      }`}
      role="group"
      aria-label={group.label}
    >
      <div className="toolbar-group-items">
        {group.items.map((item) => (
          <ToolbarItemView key={item.id} item={item} />
        ))}
        {children}
      </div>
      {showCaption ? (
        <span className="toolbar-group-caption" aria-hidden="true">
          {group.caption ?? group.label}
        </span>
      ) : null}
    </div>
  );
}
