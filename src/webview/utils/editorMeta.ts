/**
 * Editor page meta row (the in-page chip + updated/words/read-time line).
 *
 * The meta row lives inside `.editor-paper` above the editable `.markdown-editor`
 * so the metadata reads as part of the document page, matching the Flow mockup
 * and the Inspector's pill language.
 */
import { createIcon } from "../core/uiDomButtons";
import { emitExtensionEvent } from "../core/extensionEventBus";
import { openMenu, type MenuEntry } from "../core/uiDomOverlays";
import { SUGGESTED_STATUSES, getStatusStyle } from "./statusStyles";
import { createFrontmatterIconButton } from "./frontmatterIcon";
import { markContentScope } from "../shared/flowTheme";
import { observePageMargins } from "./pageMargins";

export interface EditorMetaRenderOptions {
  frontmatter: Record<string, unknown>;
  words: number;
  readingTime: string;
  updatedLabel: string;
  onCategoryClick: (anchor: HTMLElement, category: string) => void;
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** First tag from `tags` or `tag`, accepting a list or a comma/space string. */
export function firstTagValue(frontmatter: Record<string, unknown>): string {
  const raw = frontmatter.tags ?? frontmatter.tag;
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const value = stringValue(item);
      if (value) return value;
    }
    return "";
  }
  if (typeof raw === "string") {
    const first = raw
      .split(/[,\n]/)
      .map((part) => part.trim())
      .find(Boolean);
    return first ?? "";
  }
  return "";
}

/** `category · first tag`, falling back to whichever exists. */
export function metaChipLabel(frontmatter: Record<string, unknown>): string {
  const category = stringValue(frontmatter.category);
  const tag = firstTagValue(frontmatter);
  return [category, tag].filter(Boolean).join(" · ");
}

/** Plain dot-separated stats line for the paper header. */
export function buildMetaStatsParts(
  updatedLabel: string,
  words: number,
  readingTime: string,
): string[] {
  const parts: string[] = [];
  if (updatedLabel.trim()) parts.push(`Updated ${updatedLabel.trim()}`);
  parts.push(`${words} words`);
  parts.push(readingTime);
  return parts;
}

/** Put the meta bar and the ProseMirror root inside one paper card. */
export function ensureEditorPaper(
  editorElement: HTMLElement,
  metaBar: HTMLElement,
): HTMLElement {
  const parent = editorElement.parentElement;
  if (!parent) return editorElement;
  if (parent.classList.contains("editor-paper")) {
    if (metaBar.parentElement !== parent) {
      parent.insertBefore(metaBar, editorElement);
    }
    markContentScope(parent);
    observePageMargins();
    return parent;
  }
  const paper = document.createElement("div");
  paper.className = "editor-paper";
  markContentScope(paper);
  parent.insertBefore(paper, editorElement);
  paper.appendChild(metaBar);
  paper.appendChild(editorElement);
  observePageMargins();
  return paper;
}

function ensureStatsSpan(metaBar: HTMLElement): HTMLElement {
  let stats = metaBar.querySelector<HTMLElement>(".editor-meta-stats");
  if (!stats) {
    stats = document.createElement("div");
    stats.className = "editor-meta-stats";
    metaBar.insertBefore(stats, metaBar.firstChild);
  }
  return stats;
}

function appendStatPart(
  stats: HTMLElement,
  text: string,
  first: boolean,
): void {
  if (!first) {
    const sep = document.createElement("span");
    sep.className = "meta-sep";
    sep.setAttribute("aria-hidden", "true");
    sep.textContent = "·";
    stats.appendChild(sep);
  }
  const part = document.createElement("span");
  part.className = "meta-part";
  part.textContent = text;
  stats.appendChild(part);
}

/** Rebuild the in-page meta row for the current frontmatter and document stats. */
function createStatusButton(current: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "meta-status-pill";
  button.setAttribute("aria-haspopup", "menu");
  button.setAttribute("aria-expanded", "false");
  button.title = "Change status";
  const dot = document.createElement("i");
  dot.setAttribute("aria-hidden", "true");
  const label = document.createElement("span");
  label.textContent = current;
  button.append(dot, label, createIcon("chevron-down", 12));
  const style = getStatusStyle(current);
  button.style.backgroundColor = style.bg;
  button.style.color = style.color;
  button.addEventListener("click", () => {
    const statuses = [...new Set([current, ...SUGGESTED_STATUSES])];
    const entries: MenuEntry[] = statuses.map((status) => ({
      type: "radio",
      group: "status",
      label: status,
      checked: status === current,
      onSelect: () =>
        emitExtensionEvent("flowPropertyChange", {
          key: "status",
          value: status,
        }),
    }));
    openMenu(button, entries, { placement: "bottom-start", label: "Status" });
  });
  return button;
}

export function renderEditorMetaBar(
  metaBar: HTMLElement,
  opts: EditorMetaRenderOptions,
): void {
  const stats = ensureStatsSpan(metaBar);
  stats.replaceChildren();

  const fmIcon = stringValue(opts.frontmatter.icon);
  const fmCategory = stringValue(opts.frontmatter.category);
  const tag = firstTagValue(opts.frontmatter);
  const chipLabel = metaChipLabel(opts.frontmatter);
  if (fmIcon || fmCategory || tag) {
    const chip = document.createElement("span");
    chip.className = "meta-chip";
    if (fmIcon) {
      chip.appendChild(
        createFrontmatterIconButton(fmIcon, {
          className: "meta-fm-icon-btn",
          iconClassName: "meta-fm-icon",
        }),
      );
    } else {
      const lead = document.createElement("span");
      lead.className = "meta-chip-lead";
      lead.appendChild(createIcon("folder", 14));
      chip.appendChild(lead);
    }
    if (fmCategory) {
      const catBtn = document.createElement("button");
      catBtn.type = "button";
      catBtn.className = "meta-fm-cat-btn";
      catBtn.textContent = chipLabel;
      catBtn.title = `Category: ${fmCategory} — click to change`;
      catBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        opts.onCategoryClick(catBtn, fmCategory);
      });
      chip.appendChild(catBtn);
    } else if (chipLabel) {
      const label = document.createElement("span");
      label.className = "meta-chip-label";
      label.textContent = chipLabel;
      chip.appendChild(label);
    }
    stats.appendChild(chip);
  }

  const status = stringValue(opts.frontmatter.status);
  if (status) stats.appendChild(createStatusButton(status));

  const parts = buildMetaStatsParts(
    opts.updatedLabel,
    opts.words,
    opts.readingTime,
  );
  parts.forEach((part, index) => appendStatPart(stats, part, index === 0));
}
