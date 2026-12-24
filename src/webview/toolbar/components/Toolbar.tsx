import { memo, useEffect, useMemo, useRef } from "react";
import type { Editor } from "@tiptap/core";
import { AuxMoreMenu } from "../../components/AuxToolbar";
import { COMMAND_GROUP_LABELS } from "../../core/editorCommands";
import { useAiState } from "../hooks/useAiState";
import { useEditorState } from "../hooks/useEditorState";
import { useOverflow, type OverflowItem } from "../hooks/useOverflow";
import type { ToolbarPlan } from "../overflowModel";
import { buildToolbarEndItems, buildToolbarGroups } from "../toolbarGroups";
import {
  resolveDynamic,
  type ToolbarGroupConfig,
  type ToolbarItem,
} from "../toolbarTypes";
import { attachRovingToolbar } from "../rovingToolbar";
import { ToolbarContext } from "../ToolbarContext";
import { ToolbarGroupView } from "./ToolbarItems";
import { ToolbarOverflowButton } from "./ToolbarOverflowButton";
import { ToolbarProbe } from "./ToolbarProbe";

interface Props {
  editor: Editor;
}

const VIEW_GROUP = "view";

function toOverflowItems(
  groups: readonly ToolbarGroupConfig[],
): OverflowItem[] {
  return groups.flatMap((group) =>
    group.items.map((item) => ({
      id: item.id,
      group: group.id,
      end: group.id === VIEW_GROUP,
      hideRank:
        item.hideRank === undefined ? null : resolveDynamic(item.hideRank),
      labelRank: item.labelRank,
    })),
  );
}

/** Visible items of each group, with labels dropped where the plan says. */
function applyPlan(
  groups: readonly ToolbarGroupConfig[],
  plan: ToolbarPlan,
): ToolbarGroupConfig[] {
  const fit = (item: ToolbarItem): ToolbarItem =>
    item.showLabel && plan.iconOnly.has(item.id)
      ? { ...item, showLabel: false }
      : item;
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((i) => !plan.hidden.has(i.id)).map(fit),
    }))
    .filter((group) => group.items.length > 0);
}

function hiddenGroups(
  groups: readonly ToolbarGroupConfig[],
  plan: ToolbarPlan,
): ToolbarGroupConfig[] {
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((i) => plan.hidden.has(i.id)),
    }))
    .filter((group) => group.items.length > 0);
}

/**
 * The main toolbar (spec 124): left groups, » when something is hidden, then
 * Open as text, Copy link, Present, Properties and ⋯. One visible tree renders
 * per editor transaction; the width probe mounts only while measuring.
 */
export const Toolbar = memo(function Toolbar({ editor }: Props) {
  const editorState = useEditorState(editor);
  const ai = useAiState();
  const left = useMemo(
    () => buildToolbarGroups(editor, { aiText: ai.text }),
    [editor, ai.text],
  );
  const end = useMemo<ToolbarGroupConfig>(
    () => ({
      id: VIEW_GROUP,
      label: COMMAND_GROUP_LABELS.view,
      items: buildToolbarEndItems(editor),
    }),
    [editor],
  );
  const all = useMemo(() => [...left, end], [left, end]);

  const inTable = editor.isActive("table");
  // Table ▾ joins the never-hide set inside a table, so re-plan when it changes.
  const items = useMemo(() => toOverflowItems(all), [all, inTable]);

  const rowRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    return attachRovingToolbar(row, {
      returnFocus: () => editor.commands.focus(null, { scrollIntoView: false }),
    });
  }, [editor]);

  const { plan, measuring } = useOverflow({
    rowRef,
    probeRef,
    endRef,
    items,
    measureKey: `ai:${ai.text ? 1 : 0}`,
  });

  const visibleLeft = applyPlan(left, plan);
  const visibleEnd =
    applyPlan(
      [{ ...end, items: end.items.filter((i) => !plan.hidden.has(i.id)) }],
      plan,
    )[0]?.items ?? [];
  const hidden = hiddenGroups(all, plan);

  return (
    <ToolbarContext.Provider value={{ editor, editorState }}>
      <div className="toolbar-shell">
        <div
          ref={rowRef}
          className="toolbar-row"
          role="toolbar"
          aria-label="Formatting"
        >
          <div className="toolbar-groups">
            {visibleLeft.map((group) => (
              <ToolbarGroupView key={group.id} group={group} showCaption />
            ))}
            {hidden.length ? (
              <div
                className="toolbar-group toolbar-group-overflow"
                role="group"
                aria-label="More tools"
              >
                <ToolbarOverflowButton groups={hidden} />
              </div>
            ) : null}
          </div>
          <div className="toolbar-end">
            <ToolbarGroupView
              group={{ ...end, caption: "View", items: visibleEnd }}
              showCaption
            >
              <span ref={endRef} className="toolbar-more-slot">
                <AuxMoreMenu editor={editor} />
              </span>
            </ToolbarGroupView>
          </div>
        </div>

        {measuring ? <ToolbarProbe probeRef={probeRef} groups={all} /> : null}
      </div>
    </ToolbarContext.Provider>
  );
});
