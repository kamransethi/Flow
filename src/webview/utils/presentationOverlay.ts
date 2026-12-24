/**
 * Presentation overlay DOM builders: the slide overview grid and presenter
 * view (top bar, current/next previews, notes, timer). Pure DOM, styled by
 * features/presentation.css.
 */
import {
  createButton,
  createIcon,
  createIconButton,
} from "../core/uiDomButtons";
import { getFlowTheme } from "../shared/flowTheme";

export interface PresentationOverlaySlide {
  index: number;
  title: string;
  notes: string;
  nodes: HTMLElement[];
}

/** Remove editor-only chrome and speaker notes from a cloned preview node. */
export function cleanPreviewNode(node: HTMLElement): HTMLElement {
  const clone = node.cloneNode(true) as HTMLElement;
  clone.classList.remove("slide-hidden", "presentation-hidden");
  clone
    .querySelectorAll(
      ".html-comment-node, [data-html-comment-inline], [data-html-comment-block], .block-gap-indicator, .heading-fold-toggle, .heading-fold-count",
    )
    .forEach((el) => el.remove());
  return clone;
}

export function createSlidePreview(
  slide: Pick<PresentationOverlaySlide, "nodes">,
  className: string,
): HTMLElement {
  const page = document.createElement("div");
  page.className = `presentation-preview-page ${className}`.trim();
  page.setAttribute("data-theme", getFlowTheme());
  for (const node of slide.nodes) page.appendChild(cleanPreviewNode(node));
  return page;
}

function kbd(text: string): HTMLElement {
  const el = document.createElement("kbd");
  el.textContent = text;
  return el;
}

function hintItem(...parts: Array<string | HTMLElement>): HTMLElement {
  const item = document.createElement("span");
  item.className = "presentation-hint";
  for (const part of parts) {
    if (typeof part === "string") {
      item.append(document.createTextNode(part));
    } else {
      item.appendChild(part);
    }
  }
  return item;
}

function overlayButton(
  label: string,
  icon: string,
  onClick: () => void,
  extraClass = "",
): HTMLButtonElement {
  const button = createButton({
    label,
    iconStart: icon,
    variant: "ghost",
    size: "sm",
    extraClass: `presentation-overlay-action ${extraClass}`.trim(),
    onClick,
  });
  button.setAttribute("aria-label", label);
  return button;
}

function presentationChip(
  icon: string,
  title: string,
  documentName: string,
): HTMLElement {
  const chip = document.createElement("div");
  chip.className = "presentation-chip";
  const mark = document.createElement("span");
  mark.className = "presentation-mark";
  mark.appendChild(createIcon(icon, 16));
  const name = document.createElement("b");
  name.textContent = title;
  const dot = document.createElement("i");
  dot.className = "presentation-dot";
  dot.setAttribute("aria-hidden", "true");
  const file = document.createElement("span");
  file.className = "presentation-file";
  file.textContent = documentName;
  chip.append(mark, name, dot, file);
  return chip;
}

function progressBar(activeIndex: number, total: number): HTMLElement {
  const bar = document.createElement("div");
  bar.className = "presentation-progress";
  bar.setAttribute("role", "img");
  bar.setAttribute("aria-label", `Slide ${activeIndex + 1} of ${total}`);
  for (let i = 0; i < Math.max(1, total); i++) {
    const step = document.createElement("i");
    if (i < activeIndex) step.className = "is-done";
    else if (i === activeIndex) step.className = "is-current";
    bar.appendChild(step);
  }
  return bar;
}

function overlayTop(
  chip: HTMLElement,
  progress: HTMLElement | null,
  actions: HTMLElement,
): HTMLElement {
  const top = document.createElement("div");
  top.className = "presentation-overlay-top";
  top.append(chip, actions);
  if (progress) top.insertBefore(progress, actions);
  return top;
}

export function formatPresentationTimer(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export interface OverviewPanelOptions {
  slides: PresentationOverlaySlide[];
  selectedIndex: number;
  activeIndex: number;
  documentName: string;
  onPresent: (index: number) => void;
  onClose: () => void;
}

export function renderOverviewPanel(o: OverviewPanelOptions): HTMLElement {
  const root = document.createElement("div");
  root.className = "presentation-overview";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Presentation overview");

  const close = createButton({
    label: (() => {
      const label = document.createElement("span");
      label.className = "presentation-overlay-action-label";
      label.append(kbd("Esc"), document.createTextNode("Back to presentation"));
      return label;
    })(),
    variant: "ghost",
    size: "sm",
    extraClass: "presentation-overlay-action presentation-overview-close",
    onClick: o.onClose,
  });
  close.setAttribute("aria-label", "Back to presentation (Esc)");
  const actions = document.createElement("div");
  actions.className = "presentation-overlay-actions";
  actions.appendChild(close);
  root.appendChild(
    overlayTop(
      presentationChip("squares-four", "Slide overview", o.documentName),
      null,
      actions,
    ),
  );

  const grid = document.createElement("div");
  grid.className = "presentation-overview-grid";
  for (const slide of o.slides) {
    const i = slide.index;
    const card = document.createElement("button");
    card.type = "button";
    card.className = "presentation-overview-card";
    card.dataset.slideIndex = String(i);
    if (i === o.selectedIndex) card.classList.add("is-selected");
    if (i === o.activeIndex) card.classList.add("is-current");
    card.setAttribute("aria-current", i === o.activeIndex ? "true" : "false");
    card.setAttribute("aria-label", `Present slide ${i + 1}: ${slide.title}`);

    const thumb = document.createElement("div");
    thumb.className = "presentation-overview-thumb";
    thumb.appendChild(
      createSlidePreview(slide, "presentation-overview-preview"),
    );

    const meta = document.createElement("span");
    meta.className = "presentation-overview-meta";
    const num = document.createElement("span");
    num.className = "presentation-overview-num";
    num.textContent = String(i + 1).padStart(2, "0");
    const name = document.createElement("span");
    name.className = "presentation-overview-name";
    name.textContent = slide.title;
    meta.append(num, name);

    card.append(thumb, meta);
    card.addEventListener("click", () => o.onPresent(i));
    grid.appendChild(card);
  }
  root.appendChild(grid);

  const hint = document.createElement("div");
  hint.className = "presentation-overview-hint";
  hint.append(
    hintItem(kbd("←"), kbd("→"), "Choose slide"),
    hintItem(kbd("Enter"), "Present"),
    hintItem(kbd("P"), "Presenter view"),
  );
  root.appendChild(hint);
  return root;
}

export interface PresenterPanelOptions {
  slides: PresentationOverlaySlide[];
  activeIndex: number;
  elapsedMs: number;
  running: boolean;
  swapped: boolean;
  documentName: string;
  onPrev: () => void;
  onNext: () => void;
  onGo: (index: number) => void;
  onOverview: () => void;
  onSwapScreens: () => void;
  onExit: () => void;
  onToggleTimer: () => void;
  onResetTimer: () => void;
}

export function renderPresenterPanel(o: PresenterPanelOptions): HTMLElement {
  const root = document.createElement("div");
  root.className = `presentation-presenter${o.swapped ? " is-swapped" : ""}`;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Presenter view");

  const total = o.slides.length;
  const safeIndex = Math.max(0, Math.min(total - 1, o.activeIndex));
  const active = o.slides[safeIndex];
  const next = o.slides[safeIndex + 1];

  const swap = overlayButton("Swap screens", "arrow-swap", o.onSwapScreens);
  swap.setAttribute("aria-pressed", String(o.swapped));
  const overview = overlayButton("Overview", "squares-four", o.onOverview);
  const exit = createButton({
    label: (() => {
      const label = document.createElement("span");
      label.className = "presentation-overlay-action-label";
      label.append(document.createTextNode("Exit"), kbd("Esc"));
      return label;
    })(),
    iconStart: "screen-normal",
    variant: "ghost",
    size: "sm",
    extraClass: "presentation-overlay-action",
    onClick: o.onExit,
  });
  exit.setAttribute("aria-label", "Exit presentation (Esc)");
  const actions = document.createElement("div");
  actions.className = "presentation-overlay-actions";
  actions.append(swap, overview, exit);
  root.appendChild(
    overlayTop(
      presentationChip("projector-screen", "Presenter view", o.documentName),
      progressBar(safeIndex, total),
      actions,
    ),
  );

  const body = document.createElement("div");
  body.className = "presentation-presenter-body";

  const main = document.createElement("div");
  main.className = "presentation-presenter-main";
  const currentLabelRow = document.createElement("div");
  currentLabelRow.className = "presentation-presenter-labelrow";
  const currentLabel = document.createElement("span");
  currentLabel.className = "presentation-overlay-label";
  currentLabel.textContent = "Current slide";
  const pos = document.createElement("span");
  pos.className = "presentation-presenter-pos";
  const posNum = document.createElement("b");
  posNum.textContent = String(safeIndex + 1);
  pos.append(
    posNum,
    document.createTextNode(` / ${total} · ${active?.title ?? ""}`),
  );
  currentLabelRow.append(currentLabel, pos);
  const currentPreview = document.createElement("div");
  currentPreview.className = "presentation-presenter-preview";
  if (active) {
    currentPreview.appendChild(
      createSlidePreview(active, "presentation-presenter-preview-page"),
    );
  }
  main.append(currentLabelRow, currentPreview);

  const strip = document.createElement("div");
  strip.className = "presentation-presenter-strip";
  for (const slide of o.slides) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "presentation-presenter-chip";
    chip.dataset.slideIndex = String(slide.index);
    if (slide.index === safeIndex) chip.classList.add("is-active");
    const num = document.createElement("em");
    num.textContent = String(slide.index + 1).padStart(2, "0");
    const label = document.createElement("span");
    label.textContent = slide.title;
    chip.append(num, label);
    chip.addEventListener("click", () => o.onGo(slide.index));
    strip.appendChild(chip);
  }
  main.appendChild(strip);
  const hints = document.createElement("div");
  hints.className = "presentation-presenter-hint";
  hints.append(
    hintItem(kbd("←"), kbd("→"), "Move slides"),
    hintItem(kbd("O"), "Overview"),
    hintItem(kbd("P"), "Presenter"),
  );
  main.appendChild(hints);

  const side = document.createElement("aside");
  side.className = "presentation-presenter-side";

  const nextCard = document.createElement("section");
  nextCard.className = "presentation-presenter-card";
  const nextHead = document.createElement("div");
  nextHead.className = "presentation-presenter-cardhead";
  const nextLabel = document.createElement("div");
  nextLabel.className = "presentation-overlay-label";
  nextLabel.textContent = next
    ? `Next · ${next.index + 1} / ${total}`
    : "Next · end of deck";
  nextHead.appendChild(nextLabel);
  if (next) {
    const tag = document.createElement("span");
    tag.className = "presentation-presenter-tag";
    tag.textContent = next.title;
    nextHead.appendChild(tag);
  }
  nextCard.appendChild(nextHead);
  if (next) {
    const nextPreview = document.createElement("div");
    nextPreview.className = "presentation-presenter-next";
    nextPreview.appendChild(
      createSlidePreview(next, "presentation-presenter-preview-page"),
    );
    nextCard.appendChild(nextPreview);
  } else {
    const end = document.createElement("p");
    end.className = "presentation-presenter-empty";
    end.textContent = "This is the last slide.";
    nextCard.appendChild(end);
  }
  side.appendChild(nextCard);

  const notesCard = document.createElement("section");
  notesCard.className =
    "presentation-presenter-card presentation-presenter-notes-card";
  const notesHead = document.createElement("div");
  notesHead.className = "presentation-presenter-cardhead";
  const notesTitle = document.createElement("div");
  notesTitle.className = "presentation-overlay-label";
  notesTitle.textContent = "Speaker notes";
  notesHead.append(notesTitle);
  const notesBody = document.createElement("div");
  notesBody.className = "presentation-presenter-notes";
  if (active?.notes) {
    active.notes.split(/\n{2,}/).forEach((para, i) => {
      const p = document.createElement("p");
      if (i === 0) p.className = "presentation-presenter-notes-lead";
      p.textContent = para.trim();
      notesBody.appendChild(p);
    });
  } else {
    const empty = document.createElement("p");
    empty.className = "presentation-presenter-empty";
    empty.textContent = "No speaker notes on this slide.";
    notesBody.appendChild(empty);
  }
  notesCard.append(notesHead, notesBody);
  side.appendChild(notesCard);

  const timerCard = document.createElement("section");
  timerCard.className =
    "presentation-presenter-card presentation-presenter-timer";
  const clockIcon = document.createElement("span");
  clockIcon.className = "presentation-presenter-clock-icon";
  clockIcon.setAttribute("aria-hidden", "true");
  clockIcon.appendChild(createIcon("clock", 20));
  const timerText = document.createElement("div");
  timerText.className = "presentation-presenter-timer-text";
  const clock = document.createElement("b");
  clock.className = "presentation-presenter-clock";
  clock.textContent = formatPresentationTimer(o.elapsedMs);
  const timerLabel = document.createElement("span");
  timerLabel.textContent = "Elapsed";
  timerText.append(clock, timerLabel);
  const divider = document.createElement("i");
  divider.className = "presentation-presenter-timer-divider";
  divider.setAttribute("aria-hidden", "true");
  const toggle = createIconButton({
    icon: o.running ? "pause" : "play",
    label: o.running ? "Pause timer" : "Resume timer",
    size: "sm",
    extraClass: `presentation-presenter-timer-button${o.running ? " is-running" : ""}`,
    onClick: o.onToggleTimer,
  });
  const reset = createIconButton({
    icon: "refresh",
    label: "Reset timer",
    size: "sm",
    extraClass: "presentation-presenter-timer-button",
    onClick: o.onResetTimer,
  });
  const timerActions = document.createElement("div");
  timerActions.className = "presentation-presenter-timer-actions";
  timerActions.append(toggle, reset);
  timerCard.append(clockIcon, timerText, divider, timerActions);
  side.appendChild(timerCard);

  body.append(main, side);
  root.appendChild(body);
  return root;
}
