import type { RefObject } from "react";
import { OVERFLOW_PROBE_ID } from "../hooks/useOverflow";
import {
  resolveDynamic,
  type ToolbarGroupConfig,
  type ToolbarItem,
} from "../toolbarTypes";
import { ToolbarControl } from "./ToolbarControl";
import { OVERFLOW_TRIGGER } from "./ToolbarOverflowButton";

function ProbeControl({
  item,
  labelled,
  state,
}: {
  item: ToolbarItem;
  labelled: boolean;
  /** "full" as configured; "icon" with the label dropped (overflow stage 1). */
  state: "full" | "icon";
}) {
  return (
    <span
      className="ui-tooltip-anchor"
      data-probe-item={item.id}
      data-probe-state={state}
    >
      <ToolbarControl
        probe
        id={item.id}
        label={resolveDynamic(item.label)}
        icon={item.icon ? resolveDynamic(item.icon) : undefined}
        showLabel={labelled}
        caret={item.type !== "button"}
        className={item.className}
      />
    </span>
  );
}

/**
 * Every item at its natural width, plain `ToolbarControl`s only: no menus, no
 * listeners, no tooltips (spec 124 FR-005). Mounted only while measuring.
 * Items with a label stage are measured with and without their label.
 */
export function ToolbarProbe({
  probeRef,
  groups,
}: {
  probeRef: RefObject<HTMLDivElement | null>;
  groups: readonly ToolbarGroupConfig[];
}) {
  return (
    <div ref={probeRef} className="toolbar-probe" aria-hidden="true" inert>
      {groups.map((group) => (
        <div key={group.id} className="toolbar-group">
          {group.items.map((item) => (
            <span key={item.id} className="toolbar-probe-item">
              <ProbeControl
                item={item}
                labelled={Boolean(item.showLabel)}
                state="full"
              />
              {item.labelRank !== undefined && item.showLabel ? (
                <ProbeControl item={item} labelled={false} state="icon" />
              ) : null}
            </span>
          ))}
        </div>
      ))}
      <div className="toolbar-group">
        <span
          className="ui-tooltip-anchor"
          data-probe-item={OVERFLOW_PROBE_ID}
          data-probe-state="full"
        >
          <ToolbarControl probe popup {...OVERFLOW_TRIGGER} />
        </span>
      </div>
    </div>
  );
}
