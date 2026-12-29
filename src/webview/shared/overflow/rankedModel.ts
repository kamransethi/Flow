/**
 * Which toolbar items drop their label and which hide in the » menu when the
 * row is too narrow (spec 124 FR-003, FR-004, FR-007). Pure, so the policy is
 * testable without layout.
 *
 * Stage 1 drops labels by `labelRank`; stage 2 hides items one at a time by
 * `hideRank`. Items with `hideRank: null` never hide.
 */

export interface PlanItem {
  id: string;
  /** Items of one group sit together; separators sit between groups. */
  group: string;
  /** Rendered in the right-hand cluster, after the row gap. */
  end?: boolean;
  /** Width in px as rendered (with its label when it has one). */
  width: number;
  /** Width without the label; only for items with a `labelRank`. */
  iconWidth?: number;
  /** 1 hides first; `null` never hides. */
  hideRank: number | null;
  /** 1 drops its label first. */
  labelRank?: number;
}

export interface PlanMetrics {
  /** Gap between items of one group. */
  itemGap: number;
  /** Margin, padding and border before every group but the first. */
  groupGap: number;
  /** Gap between the left groups and the right-hand cluster. */
  rowGap: number;
  /** Width of the » button, in a group of its own after the left groups. */
  overflowWidth: number;
  /** Fixed width at the end of the right-hand cluster (the ⋯ menu). */
  endWidth: number;
}

export interface ToolbarPlan {
  hidden: ReadonlySet<string>;
  iconOnly: ReadonlySet<string>;
}

/** An item comes back only when this much more than its width is free. */
export const HYSTERESIS_PX = 8;

const ZERO: PlanMetrics = {
  itemGap: 0,
  groupGap: 0,
  rowGap: 0,
  overflowWidth: 0,
  endWidth: 0,
};

export const EMPTY_PLAN: ToolbarPlan = {
  hidden: new Set<string>(),
  iconOnly: new Set<string>(),
};

type Step = { kind: "icon" | "hide"; id: string };

function steps(items: readonly PlanItem[]): Step[] {
  const labels = items
    .filter((i) => i.labelRank !== undefined)
    .sort((a, b) => (a.labelRank ?? 0) - (b.labelRank ?? 0))
    .map((i): Step => ({ kind: "icon", id: i.id }));
  const hides = items
    .filter((i) => i.hideRank !== null)
    .sort((a, b) => (a.hideRank ?? 0) - (b.hideRank ?? 0))
    .map((i): Step => ({ kind: "hide", id: i.id }));
  return [...labels, ...hides];
}

function planAt(order: readonly Step[], count: number): ToolbarPlan {
  const hidden = new Set<string>();
  const iconOnly = new Set<string>();
  for (const step of order.slice(0, count)) {
    (step.kind === "icon" ? iconOnly : hidden).add(step.id);
  }
  return { hidden, iconOnly };
}

/** Width of the row in px for a plan. */
export function rowWidth(
  items: readonly PlanItem[],
  plan: ToolbarPlan,
  metrics: PlanMetrics = ZERO,
): number {
  const span = (list: readonly PlanItem[]): number => {
    let total = 0;
    let groups = 0;
    let previousGroup: string | null = null;
    for (const item of list) {
      if (plan.hidden.has(item.id)) continue;
      if (item.group !== previousGroup) {
        if (previousGroup !== null) total += metrics.groupGap;
        previousGroup = item.group;
        groups += 1;
      } else {
        total += metrics.itemGap;
      }
      total +=
        plan.iconOnly.has(item.id) && item.iconWidth !== undefined
          ? item.iconWidth
          : item.width;
    }
    return groups ? total : 0;
  };

  let left = span(items.filter((i) => !i.end));
  if (plan.hidden.size > 0) {
    left += (left > 0 ? metrics.groupGap : 0) + metrics.overflowWidth;
  }
  const endItems = items.filter((i) => i.end);
  let right = span(endItems);
  if (metrics.endWidth > 0) {
    const anyVisible = endItems.some((i) => !plan.hidden.has(i.id));
    right += (anyVisible ? metrics.itemGap : 0) + metrics.endWidth;
  }
  return left + (right > 0 ? metrics.rowGap + right : 0);
}

/** Fewest steps that fit `available` px, or every step when nothing fits. */
function fittingCount(
  items: readonly PlanItem[],
  order: readonly Step[],
  available: number,
  metrics: PlanMetrics,
): number {
  for (let count = 0; count <= order.length; count++) {
    if (rowWidth(items, planAt(order, count), metrics) <= available) {
      return count;
    }
  }
  return order.length;
}

/** How many steps of `order` the previous plan had taken. */
function appliedCount(order: readonly Step[], previous: ToolbarPlan): number {
  return order.filter((step) =>
    (step.kind === "icon" ? previous.iconOnly : previous.hidden).has(step.id),
  ).length;
}

/**
 * Labels to drop and items to hide so the row fits in `available` px. With
 * `previous`, items come back only once `HYSTERESIS_PX` more is free, so the
 * row never flips at a threshold. Returns the empty plan when nothing is
 * measurable (no layout, as in jsdom).
 */
export function planToolbar(
  items: readonly PlanItem[],
  available: number,
  previous?: ToolbarPlan,
  metrics: PlanMetrics = ZERO,
): ToolbarPlan {
  if (available <= 0) return EMPTY_PLAN;
  const order = steps(items);
  let count = fittingCount(items, order, available, metrics);
  if (previous) {
    const before = appliedCount(order, previous);
    if (count < before) {
      const strict = fittingCount(
        items,
        order,
        available - HYSTERESIS_PX,
        metrics,
      );
      count = Math.max(count, Math.min(before, strict));
    }
  }
  return planAt(order, count);
}

export function samePlan(a: ToolbarPlan, b: ToolbarPlan): boolean {
  const same = (x: ReadonlySet<string>, y: ReadonlySet<string>) =>
    x.size === y.size && [...x].every((id) => y.has(id));
  return same(a.hidden, b.hidden) && same(a.iconOnly, b.iconOnly);
}
