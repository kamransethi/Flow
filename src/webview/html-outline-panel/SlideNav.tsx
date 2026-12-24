/**
 * Spec 158: previous / next slide buttons and a "Slide N of M" label for a deck.
 * The deck itself may not answer ← → while the focus is in the outline, so the
 * buttons ask the preview to step.
 */
import { IconButton } from "../components/IconButton";

interface Props {
  /** Zero-based position of the slide on screen; -1 when unknown. */
  index: number;
  count: number;
  /** Why the buttons are off (preview hidden); omit when they work. */
  offReason?: string;
  onStep(dir: 1 | -1): void;
}

export function SlideNav({ index, count, offReason, onStep }: Props) {
  const first = index <= 0 && index !== -1;
  const last = index === count - 1;
  const prevReason =
    offReason ?? (first ? "This is the first slide" : undefined);
  const nextReason = offReason ?? (last ? "This is the last slide" : undefined);
  return (
    <div className="ho-slide-nav" role="group" aria-label="Slides">
      <IconButton
        tooltip="bottom"
        icon="chevron-left"
        label="Previous slide"
        size="sm"
        disabled={prevReason !== undefined}
        disabledReason={prevReason}
        onClick={() => onStep(-1)}
      />
      <span className="ho-slide-label" aria-live="polite">
        {index >= 0 ? `Slide ${index + 1} of ${count}` : `${count} slides`}
      </span>
      <IconButton
        tooltip="bottom"
        icon="chevron-right"
        label="Next slide"
        size="sm"
        disabled={nextReason !== undefined}
        disabledReason={nextReason}
        onClick={() => onStep(1)}
      />
    </div>
  );
}
