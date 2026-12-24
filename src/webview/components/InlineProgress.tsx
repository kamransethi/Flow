import type { CSSProperties } from "react";
import { Button } from "./Button";

export interface InlineProgressProps {
  /** 0-100. Omit for indeterminate. */
  value?: number;
  /** Accessible name and visible text, e.g. "Indexing workspace". */
  label: string;
  onStop?: () => void;
  stopLabel?: string;
}

export function clampProgress(value: number): number {
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function InlineProgress({
  value,
  label,
  onStop,
  stopLabel = "Stop",
}: InlineProgressProps) {
  const determinate = typeof value === "number" && Number.isFinite(value);
  const pct = determinate ? clampProgress(value) : undefined;
  return (
    <div
      className={`ui-inline-progress${determinate ? "" : " ui-inline-progress-indeterminate"}`}
    >
      <span className="ui-inline-progress-label">{label}</span>
      <div
        className="ui-inline-progress-bar"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div
          className="ui-inline-progress-fill"
          style={
            determinate
              ? ({ "--ui-progress": `${pct}%` } as CSSProperties)
              : undefined
          }
        />
      </div>
      {onStop ? (
        <Button variant="secondary" size="sm" onClick={onStop}>
          {stopLabel}
        </Button>
      ) : null}
    </div>
  );
}
