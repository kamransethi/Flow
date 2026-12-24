import { memo } from "react";
import { FloatingBar } from "./FloatingBar";
import { IconButton } from "./IconButton";
import { Icon } from "./Icon";
import { Slider } from "./Slider";
import { Select, type SelectOption } from "./Field";

type DividerType = "hr" | "h1" | "h12" | "none";

interface PresentationControlsProps {
  activeSlide: number;
  totalSlides: number;
  documentName: string;
  onNext: () => void;
  onPrev: () => void;
  onExit: () => void;
  onOverview: () => void;
  onPresenter: () => void;
  fontSize: number;
  minFontSize?: number;
  maxFontSize?: number;
  onFontSizeChange: (size: number) => void;
  pageWidthPct: number;
  minPageWidthPct?: number;
  onPageWidthChange: (pct: number) => void;
  dividerType: DividerType;
  onDividerTypeChange: (type: DividerType) => void;
}

const DIVIDER_OPTIONS: SelectOption[] = [
  { value: "hr", label: "Horizontal rule (---)" },
  { value: "h1", label: "Dividers and Heading 1" },
  { value: "h12", label: "Dividers and Headings 1–2" },
  { value: "none", label: "Whole document" },
];

function Kbd({ children }: { children: string }) {
  return <kbd>{children}</kbd>;
}

/**
 * Presentation chrome: a quiet top bar with identity, progress and key
 * hints, plus the bottom dock for navigation, slide tuning and Exit.
 * Persistence and fade-out are handled by the caller (features/presentation.ts).
 */
export const PresentationControls = memo(function PresentationControls({
  activeSlide,
  totalSlides,
  documentName,
  onNext,
  onPrev,
  onExit,
  onOverview,
  onPresenter,
  fontSize,
  minFontSize,
  maxFontSize,
  onFontSizeChange,
  pageWidthPct,
  minPageWidthPct,
  onPageWidthChange,
  dividerType,
  onDividerTypeChange,
}: PresentationControlsProps) {
  const steps = Array.from({ length: Math.max(1, totalSlides) }, (_, i) => (
    <i
      key={i}
      className={
        i + 1 < activeSlide
          ? "is-done"
          : i + 1 === activeSlide
            ? "is-current"
            : undefined
      }
    />
  ));
  return (
    <>
      <div
        className="presentation-topbar"
        role="region"
        aria-label="Presentation status"
      >
        <div className="presentation-chip">
          <span className="presentation-mark">
            <Icon name="flow-logo" size={16} />
          </span>
          <b>Presenting</b>
          <i className="presentation-dot" aria-hidden="true" />
          <span className="presentation-file">{documentName}</span>
        </div>
        <div
          className="presentation-progress"
          role="img"
          aria-label={`Slide ${activeSlide} of ${totalSlides}`}
        >
          {steps}
        </div>
        <div className="presentation-hints">
          <span className="presentation-hint">
            <Kbd>←</Kbd>
            <Kbd>→</Kbd>Navigate
          </span>
          <button
            type="button"
            className="presentation-hint presentation-hint-button"
            aria-label="Open slide overview (O)"
            onClick={onOverview}
          >
            <Kbd>O</Kbd>Overview
          </button>
          <button
            type="button"
            className="presentation-hint presentation-hint-button"
            aria-label="Open presenter view (P)"
            onClick={onPresenter}
          >
            <Kbd>P</Kbd>Presenter
          </button>
          <span className="presentation-hint">
            <Kbd>Esc</Kbd>Exit
          </span>
        </div>
      </div>

      <FloatingBar
        label="Presentation controls"
        position="bottom"
        className="presentation-controls presentation-dock"
      >
        <IconButton
          icon="arrow-left"
          label="Previous slide (←)"
          onClick={onPrev}
          disabled={activeSlide <= 1}
        />
        <span
          className="presentation-controls-counter"
          data-testid="presentation-counter"
          aria-live="polite"
          aria-label={`Slide ${activeSlide} of ${totalSlides}`}
        >
          {activeSlide} / {totalSlides}
        </span>
        <IconButton
          icon="arrow-right"
          label="Next slide (→)"
          onClick={onNext}
          disabled={activeSlide >= totalSlides}
          className="presentation-dock-next"
        />

        <span className="presentation-controls-separator" aria-hidden="true" />

        <span className="presentation-controls-setting" title="Text size">
          <Icon name="text-size" size={16} />
          <Slider
            size="sm"
            value={fontSize}
            min={minFontSize ?? 1}
            max={maxFontSize ?? 1.5}
            step={0.1}
            onChange={onFontSizeChange}
            formatValue={(v) => `${Math.round(v * 100)}%`}
            aria-label="Text size"
            className="presentation-controls-slider"
          />
        </span>
        <span className="presentation-controls-setting" title="Slide width">
          <Icon name="arrow-both" size={16} />
          <Slider
            size="sm"
            value={pageWidthPct}
            min={minPageWidthPct ?? 65}
            max={100}
            step={5}
            onChange={onPageWidthChange}
            formatValue={(v) => `${v}%`}
            aria-label="Slide width"
            className="presentation-controls-slider"
          />
        </span>
        <Select
          size="sm"
          value={dividerType}
          options={DIVIDER_OPTIONS}
          onChange={(e) => onDividerTypeChange(e.target.value as DividerType)}
          aria-label="Split slides"
          className="presentation-controls-select"
        />

        <span className="presentation-controls-separator" aria-hidden="true" />

        <span className="presentation-dock-exit">
          <IconButton
            icon="screen-normal"
            label="Exit presentation (Esc)"
            onClick={onExit}
            className="presentation-dock-exit-button"
          />
          <span className="presentation-dock-exit-label" aria-hidden="true">
            Exit <Kbd>Esc</Kbd>
          </span>
        </span>
      </FloatingBar>
    </>
  );
});
