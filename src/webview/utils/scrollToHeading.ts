/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

import { Editor } from "@tiptap/core";
import { buildOutlineFromEditor } from "./outline";
import { generateGfmSlug, generateLegacySlug } from "../../shared/headingUtils";

/**
 * Scroll the editor to the heading a link fragment names: its GitHub slug
 * first, then the legacy slug Flow used to write, then the heading text
 * (case-insensitive, the `[[note#Heading Text]]` form). Slugs come from the
 * shared heading model, also used by the host's `GET_FILE_HEADINGS`, and are
 * generated in document order so duplicate suffixes (`-1`, `-2`) match.
 * Returns true when a matching heading was found and scrolled to.
 */
export function scrollEditorToSlug(editor: Editor, slug: string): boolean {
  if (!slug) return false;
  let fragment = slug;
  try {
    fragment = decodeURIComponent(slug);
  } catch {
    // Keep the raw fragment when it isn't valid percent-encoding.
  }
  if (fragment.startsWith("^")) {
    return scrollEditorToBlock(editor, fragment.slice(1));
  }
  const githubSeen = new Set<string>();
  const legacySeen = new Set<string>();
  const entries = buildOutlineFromEditor(editor).map((entry) => ({
    entry,
    slug: generateGfmSlug(entry.text, githubSeen),
    legacy: generateLegacySlug(entry.text, legacySeen),
  }));
  const lower = fragment.trim().toLowerCase();
  const hit =
    entries.find((e) => e.slug === fragment) ??
    entries.find((e) => e.legacy === fragment) ??
    entries.find((e) => e.entry.text.trim().toLowerCase() === lower);
  if (!hit) return false;
  scrollToHeading(editor, hit.entry.pos);
  return true;
}

function scrollEditorToBlock(editor: Editor, id: string): boolean {
  if (!id) return false;
  const wanted = new RegExp(
    `(?:^|\\s)\\^${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`,
  );
  let target = -1;
  editor.state.doc.descendants((node, pos) => {
    if (target !== -1) return false;
    if (node.isTextblock && wanted.test(node.textContent)) {
      target = pos + 1;
      return false;
    }
    return true;
  });
  if (target === -1) return false;
  editor.chain().focus().setTextSelection(target).scrollIntoView().run();
  return true;
}

export function scrollToHeading(editor: Editor, pos: number) {
  // Focus and set selection
  editor.commands.setTextSelection(pos);
  editor.commands.focus();

  // Scroll after DOM updates
  requestAnimationFrame(() => {
    try {
      const view = editor.view;
      const domPos = view.domAtPos(pos);

      let headingElement: Node;
      if (
        domPos.node.nodeType === Node.ELEMENT_NODE &&
        domPos.offset < domPos.node.childNodes.length
      ) {
        headingElement = domPos.node.childNodes[domPos.offset];
      } else {
        headingElement = domPos.node;
      }

      if (headingElement.nodeType === Node.TEXT_NODE) {
        headingElement = headingElement.parentElement as HTMLElement;
      }

      let target = headingElement as HTMLElement;
      let depth = 0;
      while (target && !target.matches?.("h1, h2, h3, h4, h5, h6")) {
        target = target.parentElement as HTMLElement;
        depth++;
        if (depth > 10) break;
      }

      if (target) {
        const toolbar = document.querySelector(".formatting-toolbar");
        const toolbarHeight = toolbar
          ? toolbar.getBoundingClientRect().height
          : 0;
        const offset = toolbarHeight + 16;

        const scrollContainer = document.documentElement;
        const targetRect = target.getBoundingClientRect();
        const scrollTop = scrollContainer.scrollTop + targetRect.top - offset;

        scrollContainer.scrollTop = scrollTop;
      }
    } catch (error) {
      console.warn("[Outline] Could not scroll to heading:", error);
    }
  });
}
