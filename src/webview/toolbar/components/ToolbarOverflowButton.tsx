import { useEffect, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { Menu } from "../../components/Menu";
import { commandLabel } from "../../core/editorCommands";
import { onExtensionEvent } from "../../core/extensionEventBus";
import { onColourPickerRequest } from "../../core/builtinCommands";
import { overflowEntries } from "../toolbarOverflow";
import type { ToolbarGroupConfig, ToolbarPopupItem } from "../toolbarTypes";
import { ColourPopover } from "./ToolbarItems";
import { ToolbarControl } from "./ToolbarControl";

const OVERFLOW_LABEL = "More tools";

/** The » trigger's look, shared with the width probe. */
export const OVERFLOW_TRIGGER = {
  id: "overflow",
  label: OVERFLOW_LABEL,
  icon: "chevron-right",
  adornment: <Icon name="chevron-right" size={16} />,
  className: "toolbar-overflow-trigger",
} as const;

/**
 * » at the end of the left-hand groups (spec 124 FR-006). Lists the hidden
 * items by group; the Insert block menu and the colour picker open anchored
 * to », and `toolbar:close-all` closes them.
 *
 * @param groups Hidden items only, in toolbar order.
 */
export function ToolbarOverflowButton({
  groups,
}: {
  groups: readonly ToolbarGroupConfig[];
}) {
  const [open, setOpen] = useState(false);
  const [colourOpen, setColourOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popup = useRef<{ close: () => void } | null>(null);
  // Opened once » has closed: the menu and the popup share » as their anchor,
  // and the menu's teardown would otherwise clear the popup's anchoring.
  const [pending, setPending] = useState<ToolbarPopupItem | null>(null);

  useEffect(() => {
    const anchor = triggerRef.current;
    if (open || !pending || !anchor) return;
    setPending(null);
    popup.current?.close();
    popup.current =
      pending.open(anchor, () => {
        popup.current = null;
      }) ?? null;
  }, [open, pending]);

  useEffect(
    () =>
      onExtensionEvent("toolbar:close-all", () => {
        setOpen(false);
        setColourOpen(false);
        setPending(null);
        popup.current?.close();
        popup.current = null;
      }),
    [],
  );

  const hasColour = groups.some((g) => g.items.some((i) => i.type === "color"));
  useEffect(
    () =>
      hasColour ? onColourPickerRequest(() => setColourOpen(true)) : undefined,
    [hasColour],
  );

  const count = groups.reduce((n, g) => n + g.items.length, 0);
  const entries = open
    ? overflowEntries(groups, {
        openPopup: (item) => {
          setPending(item);
          setOpen(false);
        },
        openColour: () => setColourOpen(true),
      })
    : [];

  return (
    <>
      <ToolbarControl
        {...OVERFLOW_TRIGGER}
        tooltip={count === 1 ? "1 more tool" : `${count} more tools`}
        popup
        expanded={open}
        buttonRef={triggerRef}
        onClick={() => setOpen((o) => !o)}
      />
      <Menu
        open={open}
        items={entries}
        label={OVERFLOW_LABEL}
        anchorRef={triggerRef}
        keepOrder
        className="toolbar-overflow-menu"
        onClose={() => setOpen(false)}
      />
      <ColourPopover
        label={commandLabel("format.colour")}
        open={colourOpen}
        setOpen={setColourOpen}
        anchorRef={triggerRef}
      />
    </>
  );
}
