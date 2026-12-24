export const LONG_PRESS_MS = 600;

export interface LongPress {
  start(): void;
  cancel(): void;
  /** True (once) if a long press just fired, meaning the trailing click must be ignored. */
  consumeFired(): boolean;
}

/** Timer-based long-press detector, framework-agnostic so it is unit-testable. */
export function createLongPress(
  onLongPress: () => void,
  delay = LONG_PRESS_MS,
): LongPress {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let fired = false;
  const cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  return {
    start() {
      cancel();
      fired = false;
      timer = setTimeout(() => {
        timer = null;
        fired = true;
        onLongPress();
      }, delay);
    },
    cancel,
    consumeFired() {
      const was = fired;
      fired = false;
      return was;
    },
  };
}
