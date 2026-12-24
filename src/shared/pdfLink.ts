/**
 * Pure helpers for PDF links, shared by the extension host (opening a PDF from
 * a markdown link) and the PDF webview (applying `#page=N` once loaded).
 *
 * The fragment grammar follows the PDF Open Parameters spec (RFC 8118 subset):
 * `#page=3`, `#page=3&zoom=150`, `#nameddest=intro`, `#search=term`.
 */

/** Upper bound that rejects absurd page numbers before they reach pdf.js. */
const MAX_PAGE = 100_000;

export interface PdfFragment {
  /** 1-based page number. */
  page?: number;
  /** Raw `zoom` value, e.g. `150`, `page-fit`, `page-width`. */
  zoom?: string;
  /** Named destination inside the PDF. */
  nameddest?: string;
  /** Text to search for once the document loads. */
  search?: string;
}

/** Split an href at its first `#`. The returned fragment excludes the `#`. */
export function splitHref(href: string): { path: string; fragment: string } {
  const i = href.indexOf("#");
  if (i === -1) return { path: href, fragment: "" };
  return { path: href.slice(0, i), fragment: href.slice(i + 1) };
}

/** True when the href's path component (ignoring `?query` and `#fragment`) is a `.pdf` file. */
export function isPdfHref(href: string): boolean {
  const { path } = splitHref(href.trim().replace(/^<|>$/g, ""));
  const withoutQuery = path.split("?")[0];
  return /\.pdf$/i.test(withoutQuery);
}

/** True for http(s) URLs. These are never rendered in the viewer. */
export function isRemoteHref(href: string): boolean {
  return /^https?:\/\//i.test(href.trim());
}

/** Parse a PDF open-parameters fragment. Unknown or invalid keys are dropped. */
export function parsePdfFragment(fragment: string): PdfFragment {
  const result: PdfFragment = {};
  const raw = fragment.startsWith("#") ? fragment.slice(1) : fragment;
  for (const part of raw.split("&")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim().toLowerCase();
    let value = part.slice(eq + 1);
    try {
      value = decodeURIComponent(value);
    } catch {
      // Keep the raw value: a malformed escape must not drop the whole link.
    }
    if (key === "page") {
      const n = Number(value);
      if (Number.isInteger(n) && n >= 1 && n <= MAX_PAGE) result.page = n;
    } else if (key === "zoom") {
      if (
        /^(\d{1,4}(\.\d+)?|page-fit|page-width|page-actual|auto)(,.*)?$/i.test(
          value,
        )
      ) {
        result.zoom = value;
      }
    } else if (key === "nameddest") {
      if (value) result.nameddest = value;
    } else if (key === "search") {
      if (value) result.search = value;
    }
  }
  return result;
}

/**
 * URL schemes a link inside a PDF may hand to the system. Everything else
 * (`file:`, `javascript:`, `data:`, `vscode:`, custom protocols) is blocked.
 */
export function isAllowedPdfExternalUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      u.protocol === "http:" ||
      u.protocol === "https:" ||
      u.protocol === "mailto:"
    );
  } catch {
    return false;
  }
}
