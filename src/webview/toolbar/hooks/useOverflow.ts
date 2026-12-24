import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { onFlowThemeChange } from "../../shared/flowTheme";
import {
  EMPTY_PLAN,
  planToolbar,
  samePlan,
  type PlanItem,
  type PlanMetrics,
  type ToolbarPlan,
} from "../overflowModel";

/** An item to plan; widths come from the probe. */
export type OverflowItem = Omit<PlanItem, "width" | "iconWidth">;

/** `data-probe-item` of the » button in the probe. */
export const OVERFLOW_PROBE_ID = "__overflow";

interface Measurement {
  widths: Map<string, { width: number; iconWidth?: number }>;
  metrics: PlanMetrics;
}

function px(value: string | undefined): number {
  const n = parseFloat(value ?? "");
  return Number.isFinite(n) ? n : 0;
}

const widthOf = (el: Element | null | undefined): number =>
  el ? el.getBoundingClientRect().width : 0;

/**
 * Reads the static probe: every item's width as rendered (and without its
 * label when it has a label stage), plus the gaps the row's CSS puts between
 * items and groups.
 */
function measure(
  probe: HTMLElement,
  row: HTMLElement,
  end: HTMLElement | null,
): Measurement {
  const widths: Measurement["widths"] = new Map();
  probe.querySelectorAll<HTMLElement>("[data-probe-item]").forEach((el) => {
    const id = el.dataset.probeItem ?? "";
    const entry = widths.get(id) ?? { width: 0 };
    if (el.dataset.probeState === "icon") entry.iconWidth = widthOf(el);
    else entry.width = widthOf(el);
    widths.set(id, entry);
  });

  const groups = probe.querySelectorAll<HTMLElement>(".toolbar-group");
  const first = groups[0] ? getComputedStyle(groups[0]) : null;
  const second = groups[1] ? getComputedStyle(groups[1]) : null;
  return {
    widths,
    metrics: {
      itemGap: px(first?.columnGap),
      groupGap: second
        ? px(second.marginInlineStart || second.marginLeft) +
          px(second.paddingInlineStart || second.paddingLeft) +
          px(second.borderInlineStartWidth || second.borderLeftWidth)
        : 0,
      rowGap: px(getComputedStyle(row).columnGap),
      overflowWidth: widths.get(OVERFLOW_PROBE_ID)?.width ?? 0,
      endWidth: widthOf(end),
    },
  };
}

export interface UseOverflowOptions {
  rowRef: RefObject<HTMLElement | null>;
  /** The static probe; rendered only while `measuring` is true. */
  probeRef: RefObject<HTMLElement | null>;
  /** The fixed end of the right-hand cluster (⋯). */
  endRef: RefObject<HTMLElement | null>;
  /** Memoise it: a new array re-plans. */
  items: readonly OverflowItem[];
  /** Changing it re-measures (the AI switch changes the item set). */
  measureKey: string;
}

export interface OverflowState {
  plan: ToolbarPlan;
  /** Render the probe: widths are being (re)measured this commit. */
  measuring: boolean;
}

/**
 * Plans the toolbar from cached widths (spec 124 FR-005). Widths are measured
 * from a static probe on mount, after `document.fonts.ready`, on a Flow theme
 * change and when `measureKey` changes. A resize only re-plans with the cache,
 * and editor transactions never measure anything.
 */
export function useOverflow({
  rowRef,
  probeRef,
  endRef,
  items,
  measureKey,
}: UseOverflowOptions): OverflowState {
  const [request, setRequest] = useState(0);
  const token = `${measureKey}#${request}`;
  const [measured, setMeasured] = useState<{
    token: string;
    data: Measurement;
  } | null>(null);
  const measuring = measured?.token !== token;

  useEffect(() => {
    let live = true;
    const remeasure = () => {
      if (live) setRequest((n) => n + 1);
    };
    void document.fonts?.ready.then(remeasure);
    const offTheme = onFlowThemeChange(remeasure);
    return () => {
      live = false;
      offTheme();
    };
  }, []);

  useLayoutEffect(() => {
    if (!measuring) return;
    const probe = probeRef.current;
    const row = rowRef.current;
    if (!probe || !row) return;
    setMeasured({ token, data: measure(probe, row, endRef.current) });
  }, [measuring, token, probeRef, rowRef, endRef]);

  const [available, setAvailable] = useState(0);
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const read = () => setAvailable(row.clientWidth);
    read();
    if (typeof ResizeObserver === "undefined") return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(read);
    });
    observer.observe(row);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [rowRef]);

  const previous = useRef<ToolbarPlan>(EMPTY_PLAN);
  const data = measured?.data;
  const plan = useMemo(() => {
    if (!data) return previous.current;
    const planItems: PlanItem[] = items.map((item) => ({
      ...item,
      width: data.widths.get(item.id)?.width ?? 0,
      iconWidth: data.widths.get(item.id)?.iconWidth,
    }));
    const next = planToolbar(
      planItems,
      available,
      previous.current,
      data.metrics,
    );
    return samePlan(next, previous.current) ? previous.current : next;
  }, [data, available, items]);

  useLayoutEffect(() => {
    previous.current = plan;
  }, [plan]);

  return { plan, measuring };
}
