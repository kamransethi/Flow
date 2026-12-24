/**
 * Safe mount of an engine SVG (spec 168, R7): the host's SVG is parsed as
 * XML and rebuilt through an element and attribute allowlist (no style
 * elements, animation, scripts, foreign objects or external references; icon
 * images may be SVG data URLs, which a browser draws without script), then
 * attached as DOM nodes. No innerHTML.
 */

const SVG_NS = "http://www.w3.org/2000/svg";

/** Elements an engine drawing may contain; everything else is dropped with its subtree. */
const ELEMENTS = new Set(
  (
    "svg g defs symbol use a path rect circle ellipse line polyline polygon text tspan " +
    "title desc clipPath mask linearGradient radialGradient stop pattern marker image"
  ).split(" "),
);

/** Presentation and geometry attributes; `href` and `style` get their own checks. */
const ATTRIBUTES = new Set(
  (
    "id xmlns xmlns:xlink viewBox width height x y x1 y1 x2 y2 cx cy r rx ry d points transform " +
    "preserveAspectRatio fill fill-opacity fill-rule stroke stroke-width stroke-opacity " +
    "stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset stroke-miterlimit " +
    "opacity clip-path clip-rule mask text-anchor dominant-baseline alignment-baseline " +
    "font-family font-size font-weight font-style letter-spacing text-decoration dx dy " +
    "gradientUnits gradientTransform offset stop-color stop-opacity fx fy patternUnits " +
    "patternTransform clipPathUnits maskUnits maskContentUnits markerWidth markerHeight " +
    "markerUnits refX refY orient marker-start marker-mid marker-end vector-effect " +
    "visibility display textLength lengthAdjust version xml:space"
  ).split(" "),
);
const STYLE_PROPS = new Set(
  (
    "fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap " +
    "stroke-linejoin stroke-dasharray stroke-dashoffset opacity stop-color stop-opacity " +
    "font-family font-size font-weight font-style text-anchor dominant-baseline " +
    "letter-spacing text-decoration visibility display " +
    "marker-start marker-mid marker-end"
  ).split(" "),
);
const STYLE_LOCAL_URL_PROPS = new Set([
  "marker-start",
  "marker-mid",
  "marker-end",
]);
const LOCAL_URL = /^url\(\s*["']?#[\w.:-]+["']?\s*\)$/;
const DATA_IMAGE = /^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=\s]*$/i;
/**
 * The engine's icons (`aws/lambda`, `tabler/user`) are `<image>` elements with
 * an SVG data URL. An SVG loaded as an image is rendered in the browser's
 * secure static mode (no script, no external loads, no interaction), so it is
 * allowed here; on `<use>` or `<a>` it is not.
 */
const DATA_SVG_IMAGE = /^data:image\/svg\+xml(;charset=[\w-]+)?(;base64)?,/i;

function safeHref(tag: string, value: string): boolean {
  const v = value.trim();
  if (v.startsWith("#")) return true;
  return tag === "image" && (DATA_IMAGE.test(v) || DATA_SVG_IMAGE.test(v));
}

/** Keeps only `property: value` pairs from the allowlist with no url(), @import or escapes. */
function safeStyle(value: string): string {
  return value
    .split(";")
    .map((d) => d.trim())
    .filter((d) => {
      const [prop, ...rest] = d.split(":");
      const name = prop.trim();
      const val = rest.join(":").trim();
      const localMarker =
        STYLE_LOCAL_URL_PROPS.has(name) && LOCAL_URL.test(val);
      return (
        STYLE_PROPS.has(name) &&
        val !== "" &&
        (localMarker || !/url\(|@|\\|expression|javascript/i.test(val))
      );
    })
    .join(";");
}

function cleanAttributes(element: Element, tag: string): void {
  for (const attr of Array.from(element.attributes)) {
    const name = attr.name;
    const value = attr.value;
    const isHref = name === "href" || name === "xlink:href";
    let keep: boolean;
    if (isHref) keep = safeHref(tag, value);
    else if (name === "style") {
      const style = safeStyle(value);
      if (style) element.setAttribute(name, style);
      keep = style !== "";
    } else if (name.startsWith("data-")) keep = true;
    else keep = ATTRIBUTES.has(name);
    // An href that passed safeHref is a local id or an image data URL, whose
    // encoded body may contain `url(#gradient)`; it is not a CSS value.
    if (
      keep &&
      !isHref &&
      name !== "style" &&
      /url\(|@import|javascript:/i.test(value)
    ) {
      keep = LOCAL_URL.test(value.trim());
    }
    if (!keep) element.removeAttribute(name);
  }
}

function clean(element: Element): void {
  for (const node of Array.from(element.childNodes)) {
    if (node.nodeType === 3 || node.nodeType === 4) continue;
    if (node.nodeType !== 1) {
      node.remove();
      continue;
    }
    const child = node as Element;
    if (child.namespaceURI !== SVG_NS || !ELEMENTS.has(child.localName)) {
      child.remove();
    } else {
      clean(child);
    }
  }
  cleanAttributes(element, element.localName);
}

/** The cleaned `<svg>` element, or null when `svg` is not an SVG document. */
export function sanitizeOfkSvg(svg: string): SVGSVGElement | null {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const root = doc.documentElement;
  if (
    !root ||
    root.localName !== "svg" ||
    root.namespaceURI !== SVG_NS ||
    doc.getElementsByTagName("parsererror").length > 0
  ) {
    return null;
  }
  clean(root);
  return document.importNode(root, true) as unknown as SVGSVGElement;
}

/** Replaces the children of `target` with the cleaned SVG (nothing if invalid). */
export function mountOfkSvg(target: HTMLElement, svg: string): void {
  const node = sanitizeOfkSvg(svg);
  if (node) target.replaceChildren(node);
  else target.replaceChildren();
}
