/**
 * "Esc then Tab leaves the editor" (WCAG 2.1.2, spec 139). Escape arms it for
 * one Tab; any other key or a timeout disarms it. While armed a polite status
 * line says so. The caller's key handler returns `true` for the armed Tab so
 * the editor's own Tab handling is skipped and the browser moves focus.
 */

export const TAB_ESCAPE_TIMEOUT_MS = 5000;
export const TAB_ESCAPE_HINT = "Press Tab to leave the editor";

const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta"]);

export interface TabEscape {
  /** Feed every keydown; returns true when the event must skip the editor. */
  onKeyDown(event: KeyboardEvent): boolean;
  dispose(): void;
}

function hintElement(): HTMLElement {
  let el = document.querySelector<HTMLElement>(".ui-key-hint");
  if (!el) {
    el = document.createElement("div");
    el.className = "ui-key-hint";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    document.body.appendChild(el);
  }
  return el;
}

export function createTabEscape(): TabEscape {
  let armed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const setArmed = (next: boolean): void => {
    armed = next;
    clearTimeout(timer);
    const el = hintElement();
    el.textContent = next ? TAB_ESCAPE_HINT : "";
    el.classList.toggle("ui-key-hint-visible", next);
    if (next) timer = setTimeout(() => setArmed(false), TAB_ESCAPE_TIMEOUT_MS);
  };

  return {
    onKeyDown(event) {
      if (event.key === "Escape") {
        setArmed(true);
        return false;
      }
      if (!armed || MODIFIER_KEYS.has(event.key)) return false;
      setArmed(false);
      return event.key === "Tab" && !event.ctrlKey && !event.metaKey;
    },
    dispose() {
      clearTimeout(timer);
      armed = false;
      document.querySelector(".ui-key-hint")?.remove();
    },
  };
}
