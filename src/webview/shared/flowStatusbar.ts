/**
 * The shared Flow status bar used by every document/panel webview.
 *
 * One builder owns the host status items (Graph, Writing, Updates and the
 * Done flash), the theme picker, the single sun/moon mode toggle and the
 * start/end slots for surface-specific values. Surfaces mount this component
 * instead of hand-rolling their own footer; the React wrapper in
 * `components/FlowStatusbar.tsx` reuses the same builder.
 */
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import {
  FLOW_THEME_PICKER_OPTIONS,
  type FlowThemePresetId,
  type FlowThemePreviewPalette,
} from "../../shared/flowThemePresets";
import {
  isAllowedHostCommand,
  isHostCommandArgList,
  type HostCommandArg,
} from "../../shared/payloads/hostCommandPayloads";
import type {
  FlowStatusItemId,
  FlowStatusbarSnapshot,
  StatusCommand,
  StatusItemPresentation,
} from "../../shared/flowStatusbar";
import { createIcon } from "../core/uiDomButtons";
import { attachHoverCard, createPopover } from "../core/uiDomOverlays";
import { getVscodeApi } from "../utils/vscodeApi";
import {
  applyFlowMode,
  getFlowMode,
  getFlowThemePreset,
  onFlowThemeChange,
  type FlowTheme,
  type FlowThemeChange,
} from "./flowTheme";
import {
  chromeThemeFor,
  contentThemeFor,
  type FlowThemeMode,
} from "../../shared/flowThemeHtml";

const FLOW_THEME_MODES: readonly FlowThemeMode[] = ["light", "evening", "dark"];
const MODE_LABEL: Record<FlowThemeMode, string> = {
  light: "Daylight",
  evening: "Evening",
  dark: "Night",
};
const MODE_ICON: Record<FlowThemeMode, string> = {
  light: "sun",
  evening: "sun-horizon",
  dark: "moon",
};

function nextModeOf(mode: FlowThemeMode): FlowThemeMode {
  const index = FLOW_THEME_MODES.indexOf(mode);
  return FLOW_THEME_MODES[(index + 1) % FLOW_THEME_MODES.length];
}

export interface FlowStatusbarOptions {
  /** Pin to the bottom of a scrolling document surface (editor, .ofk file). */
  fixed?: boolean;
  /** Extra class on the footer, e.g. a surface-specific test hook. */
  className?: string;
  label?: string;
  /** Omit the theme picker and light/dark toggle (fixed-theme surfaces). */
  showThemeControls?: boolean;
  start?: Node | Node[];
  end?: Node | Node[];
}

export interface FlowStatusbarController {
  el: HTMLElement;
  start: HTMLElement;
  end: HTMLElement;
  setStart(content: Node | Node[] | null): void;
  setEnd(content: Node | Node[] | null): void;
  updateHost(snapshot: FlowStatusbarSnapshot): void;
  destroy(): void;
}

const HOST_ITEM_ORDER: readonly FlowStatusItemId[] = [
  "flow.status.graph",
  "flow.status.writing",
  "flow.status.updates",
];

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setSlotContent(
  slot: HTMLElement,
  content: Node | Node[] | null,
): void {
  slot.replaceChildren();
  if (content == null) return;
  slot.append(...(Array.isArray(content) ? content : [content]));
}

function ensureVsCodeApi(): void {
  if (!window.vscode) {
    const api = getVscodeApi();
    if (api) window.vscode = api as NonNullable<Window["vscode"]>;
  }
}

/** `[label](command:…)` markdown links become readable plain text. */
function plainTooltip(markdown: string): string {
  return markdown
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join(" · ");
}

function renderInlineStatus(container: HTMLElement, text: string): void {
  const pattern = /\$\(([a-z0-9~-]+)\)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      container.append(
        document.createTextNode(text.slice(lastIndex, match.index)),
      );
    }
    const token = match[1];
    const spin = token.endsWith("~spin");
    const icon = createIcon(spin ? token.slice(0, -5) : token, 14);
    if (spin) icon.classList.add("flow-status-spin");
    container.append(icon);
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < text.length) {
    container.append(document.createTextNode(text.slice(lastIndex)));
  }
}

function scalarArgs(args: unknown[] | undefined): HostCommandArg[] | undefined {
  if (!args) return undefined;
  const plain = args.filter(
    (arg): arg is HostCommandArg =>
      arg === null ||
      typeof arg === "string" ||
      typeof arg === "boolean" ||
      (typeof arg === "number" && Number.isFinite(arg)),
  );
  return isHostCommandArgList(plain) && plain.length > 0 ? plain : undefined;
}

function runStatusCommand(command: StatusCommand): void {
  if (!isAllowedHostCommand(command.command)) return;
  const args = scalarArgs(command.arguments);
  postTypedMessage(MessageType.RUN_HOST_COMMAND, {
    command: command.command,
    ...(args ? { args } : {}),
  });
}

function commandFromHref(href: string): StatusCommand | undefined {
  if (!href.startsWith("command:")) return undefined;
  const rest = href.slice("command:".length);
  const query = rest.indexOf("?");
  const command = query === -1 ? rest : rest.slice(0, query);
  if (!command) return undefined;
  if (query === -1) return { command };
  try {
    const parsed: unknown = JSON.parse(
      decodeURIComponent(rest.slice(query + 1)),
    );
    return Array.isArray(parsed) ? { command, arguments: parsed } : { command };
  } catch {
    return { command };
  }
}

/** Render a status item's Markdown tooltip with clickable command links. */
function renderStatusTooltip(
  card: HTMLElement,
  markdown: string,
  close: () => void,
): void {
  card.classList.add("flow-status-tip");
  const lines = el("div", "flow-status-tip-lines");
  const actions = el("div", "flow-status-tip-actions");
  const linkPattern = /\[([^\]]+)\]\(([^)]*)\)/g;
  for (const raw of markdown.split("\n")) {
    const line = raw.replace(/\*\*/g, "").trim();
    if (!line) continue;
    let text = "";
    let cursor = 0;
    let match: RegExpExecArray | null;
    linkPattern.lastIndex = 0;
    while ((match = linkPattern.exec(line)) !== null) {
      text += line.slice(cursor, match.index);
      cursor = match.index + match[0].length;
      const command = commandFromHref(match[2]);
      if (command) {
        const link = el(
          "button",
          "flow-status-tip-link",
          match[1],
        ) as HTMLButtonElement;
        link.type = "button";
        link.addEventListener("click", () => {
          runStatusCommand(command);
          close();
        });
        actions.append(link);
      } else {
        text += match[1];
      }
    }
    text += line.slice(cursor);
    if (text.trim()) {
      lines.append(el("div", "flow-status-tip-line", text.trim()));
    }
  }
  if (!lines.childElementCount && !actions.childElementCount) return;
  card.append(lines);
  if (actions.childElementCount) card.append(actions);
}

function statusButton(
  className: string,
  icon: string,
  text: string,
  title: string,
  onClick: () => void,
): {
  button: HTMLButtonElement;
  label: HTMLSpanElement;
  iconSlot: HTMLSpanElement;
} {
  const button = el(
    "button",
    `flow-status-item ${className}`,
  ) as HTMLButtonElement;
  button.type = "button";
  button.title = title;
  button.setAttribute("aria-label", title);
  const iconSlot = el("span", "flow-status-icon");
  iconSlot.append(createIcon(icon, 14));
  const label = el("span", "flow-status-label", text);
  button.addEventListener("click", onClick);
  return { button, label, iconSlot };
}

function statusText(className: string, text: string): HTMLSpanElement {
  return el("span", `flow-status-item ${className}`, text);
}

function swatchStrip(palette: FlowThemePreviewPalette): HTMLElement {
  const strip = el("span", "flow-theme-swatch");
  strip.setAttribute("aria-hidden", "true");
  strip.style.borderColor = palette.border;
  for (const color of [
    palette.bg,
    palette.surface,
    palette.accent,
    palette.text,
  ]) {
    const part = el("span", "flow-theme-swatch-part");
    part.style.background = color;
    strip.append(part);
  }
  return strip;
}

function themeName(preset: FlowThemePresetId): string {
  return (
    FLOW_THEME_PICKER_OPTIONS.find((option) => option.id === preset)?.name ??
    "Flow"
  );
}

export function createFlowStatusbar(
  options: FlowStatusbarOptions = {},
): FlowStatusbarController {
  ensureVsCodeApi();
  const bar = el(
    "footer",
    `flow-statusbar${options.fixed ? " flow-statusbar-fixed" : ""}${
      options.className ? ` ${options.className}` : ""
    }`,
  );
  bar.setAttribute("role", "contentinfo");
  bar.setAttribute("aria-label", options.label ?? "Flow status");

  const startSlot = el("div", "flow-statusbar-start");
  const hostSlot = el("div", "flow-statusbar-host");
  const right = el("div", "flow-statusbar-right");
  const endSlot = el("div", "flow-statusbar-end");

  const themeButton = statusButton(
    "flow-status-theme",
    "symbol-color",
    "Flow",
    "Theme: Flow",
    () => toggleThemePicker(),
  );
  const picker = createPopover({
    anchor: themeButton.button,
    placement: "top-end",
    offset: 6,
    label: "Choose theme",
    className: "flow-theme-picker",
    onClose: () => themeButton.button.focus(),
  });
  const modeButton = statusButton(
    "flow-status-mode-toggle",
    "moon",
    "",
    "Switch to dark mode",
    () => toggleMode(),
  );
  modeButton.label.hidden = true;

  right.append(
    endSlot,
    ...(options.showThemeControls === false
      ? []
      : [themeButton.button, modeButton.button]),
  );
  // themeButton.iconSlot/modeButton.iconSlot are kept on the button; place
  // them explicitly so the label stays optional for the icon-only mode toggle.
  themeButton.button.replaceChildren(themeButton.iconSlot, themeButton.label);
  modeButton.button.replaceChildren(modeButton.iconSlot);

  bar.append(startSlot, hostSlot, right);
  setSlotContent(startSlot, options.start ?? null);
  setSlotContent(endSlot, options.end ?? null);

  const initialMode = getFlowMode();
  let currentChange: FlowThemeChange = {
    mode: initialMode,
    chrome: chromeThemeFor(initialMode),
    content: contentThemeFor(initialMode),
    preset: getFlowThemePreset(),
  };
  let lastFlashId: number | undefined;
  let hostTooltips: Array<() => void> = [];

  const renderThemePicker = (
    theme: FlowTheme,
    preset: FlowThemePresetId,
  ): void => {
    const header = el("div", "flow-theme-picker-head");
    header.append(el("span", "flow-theme-picker-title", "Theme"));
    const grid = el("div", "flow-theme-grid");
    grid.setAttribute("role", "radiogroup");
    grid.setAttribute("aria-label", "Theme");
    const cards: HTMLButtonElement[] = [];
    let activeIndex = 0;

    for (const option of FLOW_THEME_PICKER_OPTIONS) {
      const palette = option[theme];
      const card = el("button", "flow-theme-card") as HTMLButtonElement;
      card.type = "button";
      card.setAttribute("role", "radio");
      card.setAttribute("aria-checked", String(option.id === preset));
      card.dataset.themePreset = option.id;
      card.title = option.name;

      const meta = el("span", "flow-theme-card-meta");
      meta.append(el("span", "flow-theme-card-name", option.name));
      const check = createIcon("check", 14);
      check.classList.add("flow-theme-card-check");
      meta.append(check);
      card.append(swatchStrip(palette), meta);

      card.addEventListener("click", () => {
        picker.close();
        applyFlowMode(currentChange.mode, option.id);
        postTypedMessage(MessageType.UPDATE_SETTING, {
          key: "flow.themePreset",
          value: option.id,
        });
      });
      if (option.id === preset) activeIndex = cards.length;
      cards.push(card);
      grid.append(card);
    }

    cards.forEach((card, index) => {
      card.tabIndex = index === activeIndex ? 0 : -1;
    });
    grid.addEventListener("keydown", (event) => {
      const current = cards.indexOf(
        document.activeElement as HTMLButtonElement,
      );
      if (current < 0) return;
      const columns = 2;
      let next = current;
      switch (event.key) {
        case "ArrowRight":
          next = current + 1;
          break;
        case "ArrowLeft":
          next = current - 1;
          break;
        case "ArrowDown":
          next = current + columns;
          break;
        case "ArrowUp":
          next = current - columns;
          break;
        case "Home":
          next = 0;
          break;
        case "End":
          next = cards.length - 1;
          break;
        default:
          return;
      }
      if (next < 0 || next >= cards.length) return;
      event.preventDefault();
      event.stopPropagation();
      cards.forEach((card, index) => {
        card.tabIndex = index === next ? 0 : -1;
      });
      cards[next].focus();
    });

    picker.el.replaceChildren(header, grid);
  };

  function toggleThemePicker(): void {
    if (picker.isOpen) {
      picker.close();
      return;
    }
    renderThemePicker(currentChange.chrome, currentChange.preset);
    picker.open();
    const active =
      picker.el.querySelector<HTMLButtonElement>(
        '.flow-theme-card[aria-checked="true"]',
      ) ?? picker.el.querySelector<HTMLButtonElement>(".flow-theme-card");
    active?.focus();
  }

  function toggleMode(): void {
    const nextMode = nextModeOf(currentChange.mode);
    applyFlowMode(nextMode);
    postTypedMessage(MessageType.UPDATE_SETTING, {
      key: "flow.theme",
      value: nextMode,
    });
  }

  const renderHostSnapshot = (snapshot: FlowStatusbarSnapshot): void => {
    for (const destroy of hostTooltips) destroy();
    hostTooltips = [];
    const items: HTMLElement[] = [];
    for (const id of HOST_ITEM_ORDER) {
      const presentation: StatusItemPresentation | undefined =
        snapshot.items[id];
      if (!presentation?.visible) continue;
      const button = el(
        "button",
        "flow-status-item flow-status-host-item",
      ) as HTMLButtonElement;
      button.type = "button";
      button.dataset.statusId = id;
      renderInlineStatus(button, presentation.text);
      const tip = plainTooltip(presentation.tooltip);
      const accessible = plainTooltip(
        presentation.text.replace(/\$\([a-z0-9~-]+\)/g, "").trim(),
      );
      button.setAttribute("aria-label", accessible || tip);
      if (presentation.background === "statusBarItem.errorBackground") {
        button.dataset.tone = "error";
      } else if (
        presentation.background === "statusBarItem.warningBackground"
      ) {
        button.dataset.tone = "warning";
      } else if (presentation.background === "statusBarItem.remoteBackground") {
        button.dataset.tone = "success";
      }
      if (presentation.command) {
        const command = presentation.command;
        button.addEventListener("click", () => runStatusCommand(command));
      } else {
        button.disabled = true;
      }
      const hover = attachHoverCard(button, {
        placement: "top-start",
        offset: 6,
        openDelay: 120,
        closeDelay: 200,
        label: accessible || tip,
        render: (card) =>
          renderStatusTooltip(card, presentation.tooltip, () => hover.close()),
      });
      button.addEventListener("click", () => hover.close());
      hostTooltips.push(() => hover.destroy());
      items.push(button);
    }
    if (snapshot.flash) {
      const flash = snapshot.flash;
      const button = el(
        "button",
        "flow-status-item flow-status-flash",
      ) as HTMLButtonElement;
      button.type = "button";
      button.dataset.tone = "success";
      button.dataset.flashId = String(flash.id);
      renderInlineStatus(button, `$(check) ${flash.message}`);
      button.title = flash.message;
      button.setAttribute("aria-label", flash.message);
      button.addEventListener("click", () =>
        runStatusCommand({ command: flash.command }),
      );
      items.push(button);
      lastFlashId = flash.id;
    } else if (lastFlashId !== undefined) {
      lastFlashId = undefined;
    }
    hostSlot.replaceChildren(...items);
    hostSlot.hidden = items.length === 0;
  };

  const syncTheme = (change: FlowThemeChange): void => {
    currentChange = change;
    const name = themeName(change.preset);
    themeButton.label.textContent = name;
    const label = `Theme: ${name}`;
    themeButton.button.title = label;
    themeButton.button.setAttribute("aria-label", label);

    const nextMode = nextModeOf(change.mode);
    const nextLabel = `Switch to ${MODE_LABEL[nextMode]} mode`;
    modeButton.button.title = nextLabel;
    modeButton.button.setAttribute("aria-label", nextLabel);
    modeButton.button.dataset.nextMode = nextMode;
    modeButton.iconSlot.replaceChildren(createIcon(MODE_ICON[change.mode], 14));
    bar.dataset.themeMode = change.mode;

    if (picker.isOpen) {
      renderThemePicker(change.chrome, change.preset);
      picker.el
        .querySelector<HTMLButtonElement>(
          '.flow-theme-card[aria-checked="true"]',
        )
        ?.focus();
    }
  };

  const onMessage = (event: MessageEvent): void => {
    const data = event.data as
      { type?: string; snapshot?: FlowStatusbarSnapshot } | undefined;
    if (data?.type !== MessageType.FLOW_STATUS_UPDATE || !data.snapshot) return;
    renderHostSnapshot(data.snapshot);
  };

  window.addEventListener("message", onMessage);
  const offTheme = onFlowThemeChange(syncTheme);
  syncTheme(currentChange);
  postTypedMessage(MessageType.FLOW_STATUS_REQUEST, {});

  return {
    el: bar,
    start: startSlot,
    end: endSlot,
    setStart(content) {
      setSlotContent(startSlot, content);
    },
    setEnd(content) {
      setSlotContent(endSlot, content);
    },
    updateHost(snapshot) {
      renderHostSnapshot(snapshot);
    },
    destroy() {
      window.removeEventListener("message", onMessage);
      offTheme();
      picker.destroy();
      for (const destroy of hostTooltips) destroy();
      hostTooltips = [];
    },
  };
}

export { statusText };
