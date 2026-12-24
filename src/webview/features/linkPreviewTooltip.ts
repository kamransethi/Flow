/**
 * linkPreviewTooltip.ts — hover-preview tooltips for links and #tags.
 *
 * Hovering a wikilink / markdown link (WikilinkNode, linkPopover) or a #tag
 * records the hover in core/hoverState and asks the host for a preview; the
 * host's LINK_PREVIEW / TAG_PREVIEW reply is rendered here if the same link
 * or tag is still hovered. Registered with the host-message router (ADR
 * 0027) — previously inline in core/messageHandler.ts.
 */

import { marked as markedInstance } from "marked";
import { sanitizeHtmlToFragment } from "../utils/sanitizeHtml";
import { MessageType } from "../../shared/messageTypes";
import {
  onHostMessage,
  type HostMessageContext,
} from "../core/hostMessageRouter";
import {
  cancelHashtagDismiss,
  cancelLinkDismiss,
  getHashtagHoverRect,
  getHashtagHoverTag,
  getLinkHoverElement,
  getLinkHoverId,
  getLinkHoverRect,
  scheduleHashtagDismiss,
  scheduleLinkDismiss,
} from "../core/hoverState";
import {
  getWikilinkCandidates,
  getWikilinkTitle,
} from "../extensions/WikilinkNode";
import { escapeHtml } from "../utils/escapeHtml";
import { applyThemeScope } from "../shared/flowTheme";
import type { LinkPreviewPayload } from "../../shared/payloads/linkPreviewPayloads";

const TOOLTIP_DISMISS_DELAY_MS = 350;
const TOOLTIP_OFFSET_PX = 6;
const TOOLTIP_VIEWPORT_PADDING_PX = 8;

export type LinkPreviewMessage = LinkPreviewPayload;

/** The decoded `#fragment` of a link identifier ("note#Heading"). */
function linkFragment(identifier: string): string {
  const raw = identifier.slice(identifier.indexOf("#") + 1);
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export interface TagPreviewMessage {
  tag: string;
  docs: Array<{ fsPath: string; title: string; identifier: string }>;
}

/** Place `tooltip` under `anchorRect`, flipping/clamping to stay on screen. */
function positionTooltip(
  tooltip: HTMLElement,
  anchorRect: DOMRect,
  origin?: Element | null,
): void {
  tooltip.style.left = `${anchorRect.left}px`;
  tooltip.style.top = `${anchorRect.bottom + TOOLTIP_OFFSET_PX}px`;
  const pointTarget =
    typeof document.elementFromPoint === "function"
      ? document.elementFromPoint(anchorRect.left, anchorRect.bottom)
      : null;
  applyThemeScope(
    tooltip,
    origin?.isConnected ? origin : (pointTarget ?? null),
  );
  document.body.appendChild(tooltip);

  const tipRect = tooltip.getBoundingClientRect();
  let nextLeft = anchorRect.left;
  let nextTop = anchorRect.bottom + TOOLTIP_OFFSET_PX;
  if (tipRect.right > window.innerWidth - TOOLTIP_VIEWPORT_PADDING_PX) {
    nextLeft = Math.max(
      TOOLTIP_VIEWPORT_PADDING_PX,
      window.innerWidth - tipRect.width - TOOLTIP_VIEWPORT_PADDING_PX,
    );
  }
  if (tipRect.bottom > window.innerHeight - TOOLTIP_VIEWPORT_PADDING_PX) {
    nextTop = Math.max(
      TOOLTIP_VIEWPORT_PADDING_PX,
      anchorRect.top - tipRect.height - TOOLTIP_OFFSET_PX,
    );
  }
  tooltip.style.left = `${nextLeft}px`;
  tooltip.style.top = `${nextTop}px`;
}

/** Render the LINK_PREVIEW tooltip for the still-hovered link. */
export function showLinkPreviewTooltip(
  message: LinkPreviewMessage,
  ctx: HostMessageContext,
): void {
  const { identifier, linkType, excerpt, broken, references } = message;
  if (getLinkHoverId() !== identifier) return;

  document.getElementById("wikilink-preview-tooltip")?.remove();
  const rect = getLinkHoverRect();
  if (!rect) return;

  const tooltip = document.createElement("div");
  tooltip.id = "wikilink-preview-tooltip";
  tooltip.className = broken
    ? "wikilink-preview-tooltip wikilink-preview-tooltip-broken"
    : "wikilink-preview-tooltip";

  const rawTitle = message.title || getWikilinkTitle(identifier) || identifier;
  const safeId = escapeHtml(identifier);

  if (broken) {
    const brokenLabel =
      linkType === "markdown"
        ? `Link target not found: ${rawTitle}`
        : `Note not found: ${rawTitle}`;
    const actionButton =
      linkType === "markdown"
        ? `<button class="wikilink-preview-tooltip-fix" data-id="${safeId}">Fix</button>`
        : `<button class="wikilink-preview-tooltip-create" data-id="${safeId}">Create page</button>`;
    tooltip.innerHTML =
      `<span class="wikilink-preview-tooltip-broken">${escapeHtml(brokenLabel)}</span>` +
      actionButton;
  } else if (!excerpt) {
    // Target exists but has no renderable excerpt (a non-markdown file —
    // PDF, CSV, image, ...). Not broken, so no "not found" styling and
    // nothing to "Fix" — the link already works.
    tooltip.innerHTML = `<div class="wikilink-preview-tooltip-title">${escapeHtml(rawTitle)}</div>`;
  } else {
    const rendered = markedInstance(excerpt) as string;
    const refsHtml =
      references && references.total > 0
        ? `<div class="wikilink-preview-tooltip-refs-title">Also referenced in ${references.total} ${references.total === 1 ? "note" : "notes"}:</div>` +
          `<ul class="wikilink-preview-tooltip-refs-list">` +
          references.sources
            .map(
              (source) =>
                `<li><a class="wikilink-preview-tooltip-ref-link" data-path="${escapeHtml(source.path)}" href="#">${escapeHtml(source.title)}</a></li>`,
            )
            .join("") +
          `</ul>`
        : "";
    const missingHtml = message.sectionMissing
      ? `<div class="wikilink-preview-tooltip-section-missing">Section “${escapeHtml(linkFragment(identifier))}” not found</div>`
      : "";
    tooltip.innerHTML =
      `<div class="wikilink-preview-tooltip-title">${escapeHtml(rawTitle)}</div>` +
      missingHtml;
    const body = document.createElement("div");
    body.className = "wikilink-preview-tooltip-body md-prose md-prose-compact";
    body.replaceChildren(sanitizeHtmlToFragment(rendered));
    tooltip.appendChild(body);
    tooltip.insertAdjacentHTML("beforeend", refsHtml);
  }

  // A wikilink matching several notes opens the nearest; say so and offer
  // to make the link explicit (shared rule: src/shared/noteResolution.ts).
  const candidates =
    linkType === "wikilink" && !broken ? getWikilinkCandidates(identifier) : [];
  if (candidates.length > 1) {
    tooltip.classList.add("wikilink-preview-tooltip-is-ambiguous");
    tooltip.insertAdjacentHTML(
      "afterbegin",
      `<div class="wikilink-preview-tooltip-ambiguous">Matches ${candidates.length} notes — opens the nearest. Link to:</div>` +
        `<ul class="wikilink-preview-tooltip-candidates">` +
        candidates
          .map(
            (c) =>
              `<li><button class="wikilink-preview-tooltip-pick" data-path="${escapeHtml(c)}">${escapeHtml(c)}</button></li>`,
          )
          .join("") +
        `</ul>`,
    );
  }

  tooltip.addEventListener("mouseenter", () => cancelLinkDismiss());
  tooltip.addEventListener("mouseleave", () => {
    scheduleLinkDismiss(() => tooltip.remove(), TOOLTIP_DISMISS_DELAY_MS);
  });
  tooltip.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    const createBtn = target.closest<HTMLElement>(
      ".wikilink-preview-tooltip-create",
    );
    if (createBtn) {
      ctx.vscode.postMessage({
        type: MessageType.CREATE_WIKILINK,
        identifier: createBtn.dataset.id ?? identifier,
      });
      tooltip.remove();
      return;
    }
    const pick = target.closest<HTMLElement>(".wikilink-preview-tooltip-pick");
    if (pick?.dataset.path) {
      retargetHoveredWikilink(ctx, pick.dataset.path);
      tooltip.remove();
      return;
    }
    if (target.closest(".wikilink-preview-tooltip-fix")) {
      const editor = ctx.getEditor();
      const anchorEl = getLinkHoverElement();
      if (editor && anchorEl) {
        const pos = editor.view.posAtDOM(anchorEl, 0);
        editor.commands.setTextSelection(pos);
        void import("../core/linkDialog").then(({ showLinkDialog }) =>
          showLinkDialog(editor),
        );
      }
      tooltip.remove();
      return;
    }
    const refLink = target.closest<HTMLElement>(
      ".wikilink-preview-tooltip-ref-link",
    );
    if (refLink) {
      e.preventDefault();
      const refPath = refLink.dataset.path;
      if (refPath) {
        ctx.vscode.postMessage({
          type: MessageType.OPEN_WIKILINK,
          identifier: refPath,
        });
      }
      tooltip.remove();
    }
  });

  positionTooltip(tooltip, rect, getLinkHoverElement());
}

/** Point the hovered wikilink at `notePath`, keeping its alias. */
function retargetHoveredWikilink(
  ctx: HostMessageContext,
  notePath: string,
): void {
  const editor = ctx.getEditor();
  const anchorEl = getLinkHoverElement();
  if (!editor || !anchorEl) return;
  const pos = editor.view.posAtDOM(anchorEl, 0);
  for (const at of [pos, pos - 1]) {
    const node = at >= 0 ? editor.state.doc.nodeAt(at) : null;
    if (node?.type.name === "wikilink") {
      editor.view.dispatch(
        editor.state.tr.setNodeMarkup(at, undefined, {
          ...node.attrs,
          identifier: notePath,
        }),
      );
      return;
    }
  }
}

/** Render the TAG_PREVIEW tooltip for the still-hovered #tag. */
export function showTagPreviewTooltip(
  message: TagPreviewMessage,
  ctx: HostMessageContext,
): void {
  const { tag, docs } = message;
  if (getHashtagHoverTag() !== tag) return;

  document.getElementById("hashtag-preview-tooltip")?.remove();
  const rect = getHashtagHoverRect();
  if (!rect) return;

  const tooltip = document.createElement("div");
  tooltip.id = "hashtag-preview-tooltip";
  tooltip.className = "hashtag-preview-tooltip";

  if (docs.length === 0) {
    tooltip.innerHTML =
      `<div class="hashtag-preview-tooltip-title">#${escapeHtml(tag)}</div>` +
      `<div class="hashtag-preview-tooltip-empty">No documents tagged with this</div>`;
  } else {
    const listHtml = docs
      .map(
        (d) =>
          `<li><a class="hashtag-preview-tooltip-doc-link" data-path="${escapeHtml(d.fsPath)}" href="#">${escapeHtml(d.title)}</a></li>`,
      )
      .join("");
    const countText = `${docs.length} document${docs.length !== 1 ? "s" : ""}`;
    tooltip.innerHTML =
      `<div class="hashtag-preview-tooltip-title">#${escapeHtml(tag)}</div>` +
      `<div class="hashtag-preview-tooltip-count">${escapeHtml(countText)}</div>` +
      `<ul class="hashtag-preview-tooltip-list">` +
      listHtml +
      `</ul>`;
  }

  tooltip.addEventListener("mouseenter", () => cancelHashtagDismiss());
  tooltip.addEventListener("mouseleave", () => {
    scheduleHashtagDismiss(() => tooltip.remove(), TOOLTIP_DISMISS_DELAY_MS);
  });
  tooltip.addEventListener("click", (e) => {
    const link = (e.target as HTMLElement).closest<HTMLElement>(
      ".hashtag-preview-tooltip-doc-link",
    );
    if (link) {
      e.preventDefault();
      const fsPath = link.dataset.path;
      if (fsPath) {
        ctx.vscode.postMessage({ type: MessageType.OPEN_TAGGED_DOC, fsPath });
      }
      tooltip.remove();
    }
  });

  positionTooltip(tooltip, rect);
}

onHostMessage(MessageType.LINK_PREVIEW, showLinkPreviewTooltip);
onHostMessage(MessageType.TAG_PREVIEW, showTagPreviewTooltip);
