/**
 * Tiered measured-overflow planner (ADR 0042 / spec 249). Pure: no DOM.
 *
 * Ladder, in order:
 *  0. pre-planner: drop duplicated information (shared title/file contract:
 *     a restating filename is not rendered; a non-duplicate decorative
 *     filename truncates to its bounded width, then drops before controls)
 *  1. drop button labels (`labelRank`, icon + tooltip + aria-label remain)
 *  2. fold `decorative` then `secondary` items into the one `⋯`
 *  3. compact essential units (readout-only / icon-only / input floor)
 *  4. fold `standard` items into `⋯`
 *  5. fold `essential` units into `⋯` only as the last resort at the floor
 * Commit items and the `⋯` trigger never fold or clip. Unit members fold and
 * compact atomically. Widening needs HYSTERESIS_PX of headroom before return.
 */
import { HYSTERESIS_PX } from "./rankedModel";
export { HYSTERESIS_PX } from "./rankedModel";

export type OverflowTier =
  "commit" | "essential" | "standard" | "secondary" | "decorative";

export interface TieredPlanItem {
  id: string;
  /** Slot / group; gaps are counted within a group and between groups. */
  group: string;
  width: number;
  /** Natural width without the label (when the item has a label stage). */
  iconWidth?: number;
  /** Width in floor compaction; when true the item hides in the floor. */
  compactWidth?: number;
  compactHidden?: boolean;
  tier: OverflowTier;
  /** Order within a tier (lower folds/compacts first). */
  rank?: number;
  /** Label-drop order (lower first). */
  labelRank?: number;
  /** Members of one unit fold and compact together. */
  unit?: string;
  /** Essential input-bearing units stay visible at every floor (no fold). */
  neverFold?: boolean;
}

export interface TieredPlanMetrics {
  itemGap: number;
  groupGap: number;
  /** Per-group overrides: item gap inside the group and gap before it. */
  itemGaps?: Readonly<Record<string, number>>;
  groupGaps?: Readonly<Record<string, number>>;
}

export interface TieredPlan {
  hidden: ReadonlySet<string>;
  iconOnly: ReadonlySet<string>;
  compacted: ReadonlySet<string>;
}

export const EMPTY_TIERED_PLAN: TieredPlan = {
  hidden: new Set<string>(),
  iconOnly: new Set<string>(),
  compacted: new Set<string>(),
};

const TIER_ORDER: Record<Exclude<OverflowTier, "commit">, number> = {
  decorative: 0,
  secondary: 1,
  standard: 2,
  essential: 3,
};

type Step =
  | { kind: "label"; ids: string[] }
  | { kind: "fold"; ids: string[] }
  | { kind: "compact"; ids: string[] };

function effectiveWidth(item: TieredPlanItem, plan: TieredPlan): number | null {
  if (plan.hidden.has(item.id)) return null;
  if (plan.compacted.has(item.id)) {
    if (item.compactHidden) return null;
    if (item.compactWidth !== undefined) return item.compactWidth;
  }
  if (plan.iconOnly.has(item.id) && item.iconWidth !== undefined) {
    return item.iconWidth;
  }
  return item.width;
}

/** Width of the row in px for a plan. */
export function tieredRowWidth(
  items: readonly TieredPlanItem[],
  plan: TieredPlan,
  metrics: TieredPlanMetrics,
): number {
  let total = 0;
  let previousGroup: string | null = null;
  for (const item of items) {
    const width = effectiveWidth(item, plan);
    if (width === null) continue;
    if (previousGroup !== null) {
      total +=
        item.group === previousGroup
          ? (metrics.itemGaps?.[item.group] ?? metrics.itemGap)
          : (metrics.groupGaps?.[item.group] ?? metrics.groupGap);
    }
    previousGroup = item.group;
    total += width;
  }
  return total;
}

function planAt(order: readonly Step[], count: number): TieredPlan {
  const hidden = new Set<string>();
  const iconOnly = new Set<string>();
  const compacted = new Set<string>();
  for (const step of order.slice(0, count)) {
    const target =
      step.kind === "label"
        ? iconOnly
        : step.kind === "fold"
          ? hidden
          : compacted;
    for (const id of step.ids) target.add(id);
  }
  return { hidden, iconOnly, compacted };
}

function groupUnits(
  items: readonly TieredPlanItem[],
  filter: (item: TieredPlanItem) => boolean,
  orderOf: (item: TieredPlanItem, index: number) => number,
): Array<{ ids: string[]; order: number }> {
  const entries: Array<{
    key: string;
    ids: string[];
    order: number;
  }> = [];
  items.forEach((item, index) => {
    if (!filter(item)) return;
    const key = item.unit ? `unit:${item.unit}` : `item:${item.id}`;
    const existing = entries.find((e) => e.key === key);
    const order = orderOf(item, index);
    if (existing) {
      existing.ids.push(item.id);
      existing.order = Math.min(existing.order, order);
    } else {
      entries.push({ key, ids: [item.id], order });
    }
  });
  return entries.sort((a, b) => a.order - b.order);
}

/** Ordered atomic steps implementing the ADR 0042 ladder. */
export function overflowSteps(items: readonly TieredPlanItem[]): Step[] {
  const labels = groupUnits(
    items,
    (item) => item.labelRank !== undefined && item.iconWidth !== undefined,
    (item, index) => (item.labelRank ?? 0) * 1000 + index,
  ).map((e): Step => ({ kind: "label", ids: e.ids }));

  const frozenUnits = new Set(
    items
      .filter((item) => item.neverFold && item.unit)
      .map((item) => item.unit as string),
  );
  const foldEntities = (tiers: readonly Exclude<OverflowTier, "commit">[]) =>
    items
      .map((item, index) => ({ item, index }))
      .filter(
        (e) =>
          e.item.tier !== "commit" &&
          tiers.includes(e.item.tier as Exclude<OverflowTier, "commit">) &&
          !e.item.neverFold &&
          !(e.item.unit && frozenUnits.has(e.item.unit)),
      )
      .reduce<
        Array<{ key: string; ids: string[]; tier: number; order: number }>
      >((acc, { item, index }) => {
        const tier = TIER_ORDER[item.tier as Exclude<OverflowTier, "commit">];
        const key = item.unit ? `unit:${item.unit}` : `item:${item.id}`;
        const existing = acc.find((a) => a.key === key);
        const order = tier * 1_000_000 + (item.rank ?? 0) * 1000 + index;
        if (existing) {
          existing.ids.push(item.id);
          existing.order = Math.min(existing.order, order);
          existing.tier = Math.min(existing.tier, tier);
        } else {
          acc.push({ key, ids: [item.id], tier, order });
        }
        return acc;
      }, [])
      .sort((a, b) => a.order - b.order)
      .map((e): Step => ({ kind: "fold", ids: e.ids }));

  const compactEntities: Array<{
    key: string;
    ids: string[];
    order: number;
  }> = [];
  items.forEach((item, index) => {
    if (
      item.tier !== "essential" ||
      (item.compactWidth === undefined && !item.compactHidden)
    ) {
      return;
    }
    const key = item.unit ? `unit:${item.unit}` : `item:${item.id}`;
    const ids = item.unit
      ? items.filter((i) => i.unit === item.unit).map((i) => i.id)
      : [item.id];
    const order = (item.rank ?? 0) * 1000 + index;
    const existing = compactEntities.find((e) => e.key === key);
    if (existing) existing.order = Math.min(existing.order, order);
    else compactEntities.push({ key, ids, order });
  });
  compactEntities.sort((a, b) => a.order - b.order);

  return [
    ...labels,
    ...foldEntities(["decorative", "secondary"]),
    ...compactEntities.map((e): Step => ({ kind: "compact", ids: e.ids })),
    ...foldEntities(["standard"]),
    ...foldEntities(["essential"]),
  ];
}

function stateHas(plan: TieredPlan, step: Step): boolean {
  const set = Boolean(
    plan.hidden.has(step.ids[0]) ||
    plan.iconOnly.has(step.ids[0]) ||
    plan.compacted.has(step.ids[0]),
  );
  if (!set) return false;
  for (const id of step.ids) {
    const inPlan =
      step.kind === "fold"
        ? plan.hidden.has(id)
        : step.kind === "label"
          ? plan.iconOnly.has(id)
          : plan.compacted.has(id);
    if (!inPlan) return false;
  }
  return true;
}

function appliedCount(order: readonly Step[], previous: TieredPlan): number {
  let count = 0;
  while (count < order.length && stateHas(previous, order[count])) count++;
  return count;
}

function fittingCount(
  items: readonly TieredPlanItem[],
  order: readonly Step[],
  available: number,
  metrics: TieredPlanMetrics,
): number {
  for (let count = 0; count <= order.length; count++) {
    if (tieredRowWidth(items, planAt(order, count), metrics) <= available) {
      return count;
    }
  }
  return order.length;
}

export function planTieredOverflow(
  items: readonly TieredPlanItem[],
  available: number,
  previous?: TieredPlan,
  metrics: TieredPlanMetrics = { itemGap: 0, groupGap: 0 },
): TieredPlan {
  if (available <= 0) return EMPTY_TIERED_PLAN;
  const order = overflowSteps(items);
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

export function sameTieredPlan(a: TieredPlan, b: TieredPlan): boolean {
  const same = (x: ReadonlySet<string>, y: ReadonlySet<string>) =>
    x.size === y.size && [...x].every((id) => y.has(id));
  return (
    same(a.hidden, b.hidden) &&
    same(a.iconOnly, b.iconOnly) &&
    same(a.compacted, b.compacted)
  );
}
