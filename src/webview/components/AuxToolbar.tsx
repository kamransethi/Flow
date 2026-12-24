/**
 * The … menu at the end of the toolbar (spec 124 US4.3).
 *
 * Entries are the registry commands with the "more" surface, in registry
 * order (ADR 0013). Theme and Light/Dark live in the shared Flow status bar,
 * not in this menu. Open as text, Copy link, Present and the Properties toggle
 * are toolbar buttons rendered by `Toolbar.tsx`.
 */

import { useState, useEffect, memo, useRef } from "react";
import type { Editor } from "@tiptap/core";
import {
  listEditorCommands,
  type EditorCommandId,
} from "../core/editorCommands";
import { commandEntry } from "../toolbar/toolbarCommands";
import { ToolbarControl } from "../toolbar/components/ToolbarControl";
import { refreshToolbars } from "../toolbar/hooks/useEditorState";
import { Menu } from "./Menu";
import type { MenuEntry } from "../core/uiDomOverlays";
import { onInspectorChange } from "../core/inspectorHost";

/** A separator goes before each of these. */
const SECTION_STARTS: ReadonlySet<EditorCommandId> = new Set<EditorCommandId>([
  "app.showInGraph",
  "app.settings",
]);

/** … entries: "more" registry commands and their section separators. */
function moreMenuEntries(editor: Editor): MenuEntry[] {
  const entries: MenuEntry[] = [];
  for (const meta of listEditorCommands({ surface: "more" })) {
    const id = meta.id as EditorCommandId;
    if (SECTION_STARTS.has(id) && entries.length > 0) {
      entries.push({ type: "separator" });
    }
    entries.push(commandEntry(editor, id));
  }
  return entries;
}

/** The … trigger and its menu. */
export const AuxMoreMenu = memo(function AuxMoreMenu({
  editor,
}: {
  editor: Editor;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // The Properties toggle's pressed state follows the panel.
  useEffect(() => onInspectorChange(refreshToolbars), []);

  const items = open ? moreMenuEntries(editor) : [];

  return (
    <>
      <ToolbarControl
        id="more"
        label="More"
        icon="ellipsis"
        popup
        expanded={open}
        className="aux-more-trigger"
        buttonRef={triggerRef}
        onClick={() => setOpen((o) => !o)}
      />
      <Menu
        open={open}
        items={items}
        label="More"
        anchorRef={triggerRef}
        placement="bottom-end"
        keepOrder
        className="aux-more-menu"
        onClose={() => setOpen(false)}
      />
    </>
  );
});
