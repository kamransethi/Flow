/**
 * Turns the SVG snapshot sent by the editor into a DOM element for the viewer
 * tab (spec 170), without innerHTML. Mermaid output keeps its `<style>` and
 * `<foreignObject>` labels, so the HTML parser is used (it reads inline SVG
 * the way the editor did); active content is then removed. The tab's CSP
 * blocks scripts as a second line.
 */
import type { Size } from "./viewportModel";

const ACTIVE_ELEMENTS = "script, iframe, object, embed, link, meta, base";
const FALLBACK_SIZE: Size = { width: 800, height: 600 };

function stripActiveContent(root: Element): void {
  for (const el of Array.from(root.querySelectorAll(ACTIVE_ELEMENTS))) {
    el.remove();
  }
  for (const el of [root, ...Array.from(root.querySelectorAll("*"))]) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const value = attr.value.trim().toLowerCase();
      if (name.startsWith("on")) el.removeAttribute(attr.name);
      else if (
        (name === "href" || name === "xlink:href" || name === "src") &&
        (value.startsWith("javascript:") || value.startsWith("data:text"))
      ) {
        el.removeAttribute(attr.name);
      }
    }
  }
}

/** The safe `<svg>` element of `markup`, or null when there is none. */
export function parseSvgMarkup(markup: string): SVGSVGElement | null {
  const parsed = new DOMParser().parseFromString(markup, "text/html");
  const svg = parsed.querySelector("svg");
  if (!svg) return null;
  stripActiveContent(svg);
  return document.importNode(svg, true) as unknown as SVGSVGElement;
}

function positive(value: string | null): number | null {
  if (!value || value.trim().endsWith("%")) return null;
  const n = Number.parseFloat(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** The drawing's natural size: viewBox first, then width/height attributes. */
export function naturalSize(svg: SVGSVGElement): Size {
  const box = svg
    .getAttribute("viewBox")
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  if (box && box.length === 4 && box[2] > 0 && box[3] > 0) {
    return { width: box[2], height: box[3] };
  }
  const width = positive(svg.getAttribute("width"));
  const height = positive(svg.getAttribute("height"));
  return width && height ? { width, height } : FALLBACK_SIZE;
}

/**
 * Prepare the element for explicit sizing by the viewer: a viewBox matching
 * its natural size, no max-width/percentage width from the card layout.
 */
export function prepareForViewer(svg: SVGSVGElement): Size {
  const size = naturalSize(svg);
  if (!svg.getAttribute("viewBox")) {
    svg.setAttribute("viewBox", `0 0 ${size.width} ${size.height}`);
  }
  svg.style.removeProperty("max-width");
  svg.style.removeProperty("width");
  svg.style.removeProperty("height");
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  return size;
}

/** Size the element on screen for `scale` (vector re-layout, stays sharp). */
export function applySvgScale(
  svg: SVGSVGElement,
  size: Size,
  scale: number,
): void {
  svg.setAttribute("width", String(size.width * scale));
  svg.setAttribute("height", String(size.height * scale));
}
