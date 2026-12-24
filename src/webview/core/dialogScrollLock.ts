/**
 * Body class that freezes background scroll while one or more modals are
 * open (see `body.dialog-scroll-lock` in dialogSystem.css). Ref-counted so
 * nested/stacked dialogs (e.g. a confirmation dialog opened from within
 * another dialog) don't unlock the background until the last one closes.
 *
 * Exported so `settingsOverlay.ts` — which builds its own overlay rather than
 * going through `DialogSystem.open()` — can share the same lock instead of
 * reimplementing it (it previously toggled a body class with no matching CSS
 * rule, so the editor behind the Settings overlay stayed scrollable).
 */
let scrollLockCount = 0;
export function lockBodyScroll(): () => void {
  scrollLockCount++;
  document.body.classList.add("dialog-scroll-lock");
  let released = false;
  return () => {
    if (released) return;
    released = true;
    scrollLockCount = Math.max(0, scrollLockCount - 1);
    if (scrollLockCount === 0) {
      document.body.classList.remove("dialog-scroll-lock");
    }
  };
}
