/**
 * Allowlist for a textStyle color mark's value before it is written into a
 * `style="color: …"` attribute (exports, and table cells in saved markdown).
 *
 * Escaping quotes/angle brackets only prevents breaking OUT of the style
 * attribute — it doesn't stop CSS syntax (e.g.
 * `red; background: url(https://attacker.example/x.png)`) from riding along
 * inside it. Only accept the value shapes @tiptap/extension-color actually
 * produces (hex) plus common CSS color forms, and drop anything else.
 */
const SAFE_CSS_COLOR_RE =
  /^(#[0-9a-fA-F]{3,8}|rgba?\(\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*(,\s*(0|1|0?\.\d+)\s*)?\)|hsla?\(\s*\d{1,3}\s*,\s*\d{1,3}%\s*,\s*\d{1,3}%\s*(,\s*(0|1|0?\.\d+)\s*)?\)|[a-zA-Z]+)$/;

export function isSafeCssColor(color: string): boolean {
  return SAFE_CSS_COLOR_RE.test(color);
}
