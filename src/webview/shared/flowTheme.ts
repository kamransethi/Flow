/**
 * The one place a webview applies the Flow theme.
 *
 * `flow.theme` is a three-value mode (Daylight, Evening, Night); each scope
 * renders a resolved two-state `data-theme`: the root (chrome) uses the mode's
 * chrome theme and every `[data-flow-content]` element uses its content theme
 * (Evening = dark chrome + light content). `data-theme` and
 * `data-theme-preset` go on BOTH `<html>` and `<body>` because token scopes
 * resolve against either element (see ADR 0004). Floating overlays copy their
 * origin's scope with `applyThemeScope`. `color-scheme` makes native controls
 * and scrollbars match. The host sends FLOW_THEME_UPDATE to every open Flow
 * webview when `theme` or `themePreset` changes.
 */
import { MessageType } from "../../shared/messageTypes";
import {
  chromeThemeFor,
  contentThemeFor,
  isFlowThemeMode,
  type FlowThemeMode,
} from "../../shared/flowThemeHtml";
import {
  toFlowThemePreset,
  type FlowThemePresetId,
} from "../../shared/flowThemePresets";

export type FlowTheme = "light" | "dark";

export const FLOW_THEME_EVENT = "flow-theme-change";
export const FLOW_CONTENT_SCOPE_ATTR = "data-flow-content";

export interface FlowThemeChange {
  mode: FlowThemeMode;
  chrome: FlowTheme;
  content: FlowTheme;
  preset: FlowThemePresetId;
}

export function isFlowTheme(value: unknown): value is FlowTheme {
  return value === "light" || value === "dark";
}

/** Nearest themed ancestor of `el`, or the document root. */
function scopeElement(el?: Element | null): Element {
  return el?.closest("[data-theme]") ?? document.documentElement;
}

export function getFlowMode(): FlowThemeMode {
  const root = document.documentElement;
  const attr = root.getAttribute("data-flow-mode");
  if (isFlowThemeMode(attr)) return attr;
  // Host HTML that predates data-flow-mode still carries the two-state theme.
  return root.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

/** Resolved two-state theme of `el`'s scope; default is the root chrome scope. */
export function getFlowTheme(el?: Element | null): FlowTheme {
  const attr = scopeElement(el).getAttribute("data-theme");
  return attr === "dark" ? "dark" : "light";
}

export function getFlowThemePreset(el?: Element | null): FlowThemePresetId {
  return toFlowThemePreset(scopeElement(el).getAttribute("data-theme-preset"));
}

/** Applies a mode and preset to the root and every content scope; omit
 * `preset` to keep the current one. */
export function applyFlowMode(mode: FlowThemeMode, preset?: unknown): void {
  const root = document.documentElement;
  const nextPreset =
    preset === undefined ? getFlowThemePreset() : toFlowThemePreset(preset);
  const chrome = chromeThemeFor(mode);
  const content = contentThemeFor(mode);
  const changed =
    root.getAttribute("data-flow-mode") !== mode ||
    root.getAttribute("data-theme") !== chrome ||
    root.getAttribute("data-theme-preset") !== nextPreset;
  for (const target of [root, document.body]) {
    if (!target) continue;
    target.setAttribute("data-theme", chrome);
    target.setAttribute("data-theme-preset", nextPreset);
    target.setAttribute("data-flow-mode", mode);
    target.classList.toggle("dark", chrome === "dark");
  }
  root.style.colorScheme = chrome;
  for (const scope of document.querySelectorAll<HTMLElement>(
    `[${FLOW_CONTENT_SCOPE_ATTR}]`,
  )) {
    scope.setAttribute("data-theme", content);
    scope.setAttribute("data-theme-preset", nextPreset);
  }
  if (changed) {
    window.dispatchEvent(
      new CustomEvent<FlowThemeChange>(FLOW_THEME_EVENT, {
        detail: { mode, chrome, content, preset: nextPreset },
      }),
    );
  }
}

/** Marks `el` as a content scope and stamps the current content theme on it. */
export function markContentScope(el: HTMLElement): void {
  el.setAttribute(FLOW_CONTENT_SCOPE_ATTR, "");
  el.setAttribute("data-theme", contentThemeFor(getFlowMode()));
  el.setAttribute("data-theme-preset", getFlowThemePreset());
  copyMermaidScheme(el);
}

const MERMAID_SCHEME_ATTR = "data-mermaid-color-scheme";

function copyMermaidScheme(el: HTMLElement): void {
  const scheme = document.documentElement.getAttribute(MERMAID_SCHEME_ATTR);
  if (scheme) el.setAttribute(MERMAID_SCHEME_ATTR, scheme);
  else el.removeAttribute(MERMAID_SCHEME_ATTR);
}

/** Mirrors the Mermaid colour scheme onto every content scope (its tokens
 * key off both the scheme and the scope's theme). */
export function syncMermaidSchemeScopes(): void {
  for (const scope of document.querySelectorAll<HTMLElement>(
    `[${FLOW_CONTENT_SCOPE_ATTR}]`,
  )) {
    copyMermaidScheme(scope);
  }
}

/** Copies the theme scope of `origin` onto `el` (an overlay follows its trigger). */
export function applyThemeScope(
  el: HTMLElement,
  origin?: Element | null,
): void {
  const scope = origin?.closest("[data-theme]") ?? document.documentElement;
  el.setAttribute("data-theme", getFlowTheme(scope));
  el.setAttribute("data-theme-preset", getFlowThemePreset(scope));
}

/** Subscribe to theme changes; returns the unsubscribe function. */
export function onFlowThemeChange(
  callback: (change: FlowThemeChange) => void,
): () => void {
  const handler = (event: Event): void => {
    const detail = (event as CustomEvent<Partial<FlowThemeChange>>).detail;
    if (!detail || !isFlowThemeMode(detail.mode)) return;
    callback({
      mode: detail.mode,
      chrome: isFlowTheme(detail.chrome)
        ? detail.chrome
        : chromeThemeFor(detail.mode),
      content: isFlowTheme(detail.content)
        ? detail.content
        : contentThemeFor(detail.mode),
      preset: toFlowThemePreset(detail.preset),
    });
  };
  window.addEventListener(FLOW_THEME_EVENT, handler);
  return () => window.removeEventListener(FLOW_THEME_EVENT, handler);
}

/** Light/dark of the VS Code color theme, read from the webview body class. */
export function vscodeThemeFromBody(): FlowTheme {
  const cls = document.body?.classList;
  if (
    cls?.contains("vscode-light") ||
    cls?.contains("vscode-high-contrast-light")
  ) {
    return "light";
  }
  return cls?.contains("vscode-dark") || cls?.contains("vscode-high-contrast")
    ? "dark"
    : "light";
}

function vscodeModeFromBody(): FlowThemeMode {
  return vscodeThemeFromBody() === "dark" ? "dark" : "light";
}

/**
 * Follow the VS Code color theme instead of the Flow `theme` setting: VS Code
 * rewrites the body class on a theme change, so observe it. The Flow
 * FLOW_THEME_UPDATE broadcast is not listened to in this mode. Returns the
 * stop function.
 */
export function initVsCodeTheme(): () => void {
  applyFlowMode(vscodeModeFromBody());
  const observer = new MutationObserver(() =>
    applyFlowMode(vscodeModeFromBody()),
  );
  observer.observe(document.body, {
    attributes: true,
    attributeFilter: ["class"],
  });
  return () => observer.disconnect();
}

let hostListenerInstalled = false;
let themeLocked = false;

/**
 * Apply the mode the host rendered into the page and keep following the
 * host's FLOW_THEME_UPDATE broadcasts. Safe to call more than once. With
 * `lockToDark`, the surface stays in dark mode while still following the
 * host's active theme preset (using that preset's dark colors).
 */
export function initFlowTheme(
  initial: unknown,
  options: { lockToDark?: boolean } = {},
): FlowThemeMode {
  themeLocked = Boolean(options.lockToDark);
  const mode: FlowThemeMode = themeLocked
    ? "dark"
    : isFlowThemeMode(initial)
      ? initial
      : getFlowMode();
  applyFlowMode(mode, getFlowThemePreset());
  if (!hostListenerInstalled) {
    hostListenerInstalled = true;
    window.addEventListener("message", (event: MessageEvent) => {
      const data = event.data as
        | {
            type?: string;
            theme?: unknown;
            preset?: unknown;
            payload?: { theme?: unknown; preset?: unknown };
          }
        | undefined;
      if (data?.type !== MessageType.FLOW_THEME_UPDATE) return;
      const rawPreset = data.preset ?? data.payload?.preset;
      if (themeLocked) {
        applyFlowMode("dark", rawPreset === undefined ? undefined : rawPreset);
        return;
      }
      const next = data.theme ?? data.payload?.theme;
      if (!isFlowThemeMode(next)) return;
      applyFlowMode(next, rawPreset === undefined ? undefined : rawPreset);
    });
  }
  return mode;
}
