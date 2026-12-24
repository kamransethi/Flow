import type { Editor } from "@tiptap/core";
import type { Node as ProsemirrorNode } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { splitWikilinkIdentifier } from "../../shared/wikilinkSyntax";

const EXTERNAL_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const WINDOWS_DRIVE_RE = /^[a-zA-Z]:[\\/]/;

function isLocalHref(href: string): boolean {
  if (href.startsWith("#")) return false;
  return !EXTERNAL_SCHEME_RE.test(href) || WINDOWS_DRIVE_RE.test(href);
}

/** Convert a local Markdown `.md` link into wikilink parts, or null. */
export function wikilinkFromMarkdown(
  href: string,
  text: string,
): { identifier: string; alias: string } | null {
  if (!isLocalHref(href) || href.startsWith("#")) return null;
  const hash = href.indexOf("#");
  const pathPart = hash === -1 ? href : href.slice(0, hash);
  const fragment = hash === -1 ? "" : href.slice(hash + 1);
  if (!/\.(md|markdown)$/i.test(pathPart)) return null;
  let target = pathPart
    .replace(/\\/g, "/")
    .replace(/^\.\//, "")
    .replace(/\.(md|markdown)$/i, "");
  try {
    target = decodeURIComponent(target);
  } catch {
    // keep raw target
  }
  if (!target) return null;
  const base = target.split("/").pop() ?? target;
  const label = text.trim();
  return {
    identifier: `${target}${fragment ? `#${fragment}` : ""}`,
    alias: label && label !== base && label !== target ? label : "",
  };
}

/** Markdown link text/href for a wikilink, preserving a display alias. */
export function markdownFromWikilink(
  identifier: string,
  alias: string,
): { href: string; text: string } {
  const { target, fragment } = splitWikilinkIdentifier(identifier);
  const base = target.replace(/\.(md|markdown)$/i, "");
  const hasExt = /\.(md|markdown)$/i.test(target);
  const path = target.includes("/") ? base : `./${base}`;
  return {
    href: `${path}${hasExt ? "" : ".md"}${fragment ? `#${fragment}` : ""}`,
    text: alias || target.split("/").pop() || target,
  };
}

/** Replace a rendered Markdown link with a wikilink node in the editor. */
export function convertMarkdownLinkToWikilink(
  editor: Editor,
  link: HTMLElement,
  href: string,
): boolean {
  const conversion = wikilinkFromMarkdown(href, link.textContent ?? "");
  if (!conversion) return false;
  const from = editor.view.posAtDOM(link, 0);
  const to = from + (link.textContent?.length ?? 0);
  editor
    .chain()
    .focus()
    .deleteRange({ from, to })
    .insertContent({
      type: "wikilink",
      attrs: {
        identifier: conversion.identifier,
        alias: conversion.alias,
        broken: false,
        embedded: false,
      },
    })
    .run();
  return true;
}

/** Replace a wikilink node with a Markdown link mark at its position. */
export function convertWikilinkToMarkdownLink(
  view: EditorView,
  pos: number,
  node: ProsemirrorNode,
): void {
  const identifier = (node.attrs.identifier as string) || "";
  const alias = (node.attrs.alias as string) || "";
  const md = markdownFromWikilink(identifier, alias);
  const mark = view.state.schema.marks.link?.create({ href: md.href });
  view.dispatch(
    view.state.tr.replaceWith(
      pos,
      pos + node.nodeSize,
      view.state.schema.text(md.text, mark ? [mark] : []),
    ),
  );
  view.focus();
}
