/**
 * Codicon font loading for the toolbars. Icons themselves are rendered by the
 * shared `Icon` component.
 */

let codiconCheckScheduled = false;

export function ensureCodiconFont() {
  if (codiconCheckScheduled) return;
  codiconCheckScheduled = true;

  if (!("fonts" in document) || typeof document.fonts?.load !== "function") {
    document.documentElement.classList.add("codicon-fallback");
    return;
  }

  document.fonts
    .load('16px "codicon"')
    .then(() => {
      const available = document.fonts.check('16px "codicon"');
      if (!available) {
        document.documentElement.classList.add("codicon-fallback");
      } else {
        document.documentElement.classList.remove("codicon-fallback");
      }
    })
    .catch(() => {
      document.documentElement.classList.add("codicon-fallback");
    });
}
