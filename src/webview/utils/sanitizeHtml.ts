/**
 * Sanitises HTML rendered from untrusted text (LLM output, hover previews of
 * notes) with DOMPurify and returns a fragment so callers use
 * `replaceChildren` and never assign `innerHTML` with unchecked strings.
 */

import DOMPurify from "dompurify";

const ALLOWED_TAGS = [
  "a",
  "b",
  "blockquote",
  "br",
  "code",
  "del",
  "em",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "i",
  "li",
  "ol",
  "p",
  "pre",
  "s",
  "strong",
  "sub",
  "sup",
  "table",
  "tbody",
  "td",
  "th",
  "thead",
  "tr",
  "ul",
];

/** Parses `html` and returns a fragment with unsafe markup removed. */
export function sanitizeHtmlToFragment(html: string): DocumentFragment {
  const fragment = DOMPurify.sanitize(html, {
    RETURN_DOM_FRAGMENT: true,
    ALLOWED_TAGS,
    FORBID_ATTR: ["style"],
  }) as unknown as DocumentFragment;
  for (const link of fragment.querySelectorAll("a[href]")) {
    link.setAttribute("rel", "noopener noreferrer");
  }
  return fragment;
}
