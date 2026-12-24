/**
 * @jest-environment jsdom
 */
import {
  applyFlowMode,
  applyThemeScope,
  getFlowMode,
  getFlowTheme,
  getFlowThemePreset,
  initFlowTheme,
  initVsCodeTheme,
  markContentScope,
  onFlowThemeChange,
  syncMermaidSchemeScopes,
} from "../../../webview/shared/flowTheme";
import { MessageType } from "../../../shared/messageTypes";

const broadcast = (theme: string, preset?: string) =>
  window.dispatchEvent(
    new MessageEvent("message", {
      data: {
        type: MessageType.FLOW_THEME_UPDATE,
        theme,
        ...(preset === undefined ? {} : { preset }),
      },
    }),
  );

function el(tag = "div"): HTMLElement {
  return document.createElement(tag);
}

function clearRoot() {
  const root = document.documentElement;
  const body = document.body;
  for (const key of ["data-theme", "data-theme-preset", "data-flow-mode"]) {
    root.removeAttribute(key);
    body.removeAttribute(key);
  }
  root.style.colorScheme = "";
  root.className = "";
  body.className = "";
}

describe("flowTheme", () => {
  beforeEach(() => {
    document.body.replaceChildren();
    clearRoot();
  });

  it("sets data-theme, preset, mode and color-scheme on html and body", () => {
    applyFlowMode("dark", "warm-editorial");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(document.body.getAttribute("data-theme")).toBe("dark");
    expect(document.documentElement.getAttribute("data-theme-preset")).toBe(
      "warm-editorial",
    );
    expect(document.body.getAttribute("data-theme-preset")).toBe(
      "warm-editorial",
    );
    expect(document.documentElement.getAttribute("data-flow-mode")).toBe(
      "dark",
    );
    expect(document.body.getAttribute("data-flow-mode")).toBe("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(getFlowMode()).toBe("dark");
    expect(getFlowTheme()).toBe("dark");
    expect(getFlowThemePreset()).toBe("warm-editorial");
  });

  it("defaults to light mode and the flow preset", () => {
    expect(getFlowMode()).toBe("light");
    expect(getFlowTheme()).toBe("light");
    expect(getFlowThemePreset()).toBe("flow");
  });

  it("Evening renders dark chrome and light content scopes", () => {
    applyFlowMode("evening", "nordic-paper");
    const paper = el();
    document.body.appendChild(paper);
    markContentScope(paper);

    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(document.body.getAttribute("data-theme")).toBe("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(getFlowMode()).toBe("evening");
    expect(paper.hasAttribute("data-flow-content")).toBe(true);
    expect(paper.getAttribute("data-theme")).toBe("light");
    expect(paper.getAttribute("data-theme-preset")).toBe("nordic-paper");
    expect(getFlowTheme(paper)).toBe("light");

    applyFlowMode("dark");
    expect(getFlowTheme(paper)).toBe("dark");
    expect(paper.getAttribute("data-theme-preset")).toBe("nordic-paper");

    applyFlowMode("light");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(getFlowTheme(paper)).toBe("light");
  });

  it("initializes a content scope from the current root mode", () => {
    applyFlowMode("evening", "warm-editorial");
    const paper = el();
    markContentScope(paper);
    expect(paper.getAttribute("data-theme")).toBe("light");
    expect(paper.getAttribute("data-theme-preset")).toBe("warm-editorial");
  });

  it("mirrors the Mermaid colour scheme onto content scopes", () => {
    document.documentElement.setAttribute(
      "data-mermaid-color-scheme",
      "neutral",
    );
    const paper = el();
    document.body.appendChild(paper);
    markContentScope(paper);
    expect(paper.getAttribute("data-mermaid-color-scheme")).toBe("neutral");

    document.documentElement.setAttribute("data-mermaid-color-scheme", "flow");
    syncMermaidSchemeScopes();
    expect(paper.getAttribute("data-mermaid-color-scheme")).toBe("flow");
    document.documentElement.removeAttribute("data-mermaid-color-scheme");
    syncMermaidSchemeScopes();
    expect(paper.hasAttribute("data-mermaid-color-scheme")).toBe(false);
  });

  it("keeps the active preset when only the mode changes", () => {
    applyFlowMode("light", "nordic-paper");
    applyFlowMode("dark");
    expect(getFlowTheme()).toBe("dark");
    expect(getFlowThemePreset()).toBe("nordic-paper");
    applyFlowMode("evening");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(getFlowMode()).toBe("evening");
    expect(getFlowThemePreset()).toBe("nordic-paper");
  });

  it("owns each content scope's theme and resolves getters per scope", () => {
    const chrome = el("button");
    document.body.appendChild(chrome);
    const paper = el();
    const content = el("span");
    paper.appendChild(content);
    document.body.appendChild(paper);
    markContentScope(paper);

    applyFlowMode("evening", "fintech-slate");
    expect(getFlowTheme(chrome)).toBe("dark");
    expect(getFlowTheme(content)).toBe("light");
    expect(getFlowThemePreset(content)).toBe("fintech-slate");
    expect(getFlowTheme(el("div"))).toBe("dark");
  });

  it("notifies subscribers when mode or preset changes", () => {
    const seen: string[] = [];
    const off = onFlowThemeChange((change) =>
      seen.push(
        `${change.mode}:${change.chrome}/${change.content}:${change.preset}`,
      ),
    );
    applyFlowMode("evening", "warm-editorial");
    applyFlowMode("evening", "warm-editorial");
    applyFlowMode("dark", "warm-editorial");
    applyFlowMode("light", "warm-editorial");
    applyFlowMode("light", "nordic-paper");
    off();
    applyFlowMode("dark", "flow");
    expect(seen).toEqual([
      "evening:dark/light:warm-editorial",
      "dark:dark/dark:warm-editorial",
      "light:light/light:warm-editorial",
      "light:light/light:nordic-paper",
    ]);
  });

  it("copies the origin's scope onto an overlay element", () => {
    applyFlowMode("light", "flow");
    const paper = el();
    const link = el("a");
    paper.appendChild(link);
    const chromeButton = el("button");
    document.body.append(chromeButton, paper);
    markContentScope(paper);

    applyFlowMode("evening", "rose-lumiere");

    const fromPaper = el();
    applyThemeScope(fromPaper, link);
    expect(fromPaper.getAttribute("data-theme")).toBe("light");
    expect(fromPaper.getAttribute("data-theme-preset")).toBe("rose-lumiere");

    const fromChrome = el();
    applyThemeScope(fromChrome, chromeButton);
    expect(fromChrome.getAttribute("data-theme")).toBe("dark");
    expect(fromChrome.getAttribute("data-theme-preset")).toBe("rose-lumiere");

    const fromDetached = el();
    applyThemeScope(fromDetached, el());
    expect(fromDetached.getAttribute("data-theme")).toBe("dark");

    const fromNothing = el();
    applyThemeScope(fromNothing);
    expect(fromNothing.getAttribute("data-theme")).toBe("dark");
  });

  it("follows FLOW_THEME_UPDATE mode and preset messages from the host", () => {
    initFlowTheme("light");
    const paper = el();
    document.body.appendChild(paper);
    markContentScope(paper);

    broadcast("evening", "executive-navy");
    expect(getFlowMode()).toBe("evening");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(getFlowTheme(paper)).toBe("light");
    expect(paper.getAttribute("data-theme-preset")).toBe("executive-navy");
    expect(getFlowThemePreset()).toBe("executive-navy");
  });

  it("keeps the host-rendered initial preset and falls back on invalid values", () => {
    document.documentElement.setAttribute("data-theme-preset", "fintech-slate");
    initFlowTheme("light");
    expect(getFlowThemePreset()).toBe("fintech-slate");
    broadcast("dark", "not-a-preset");
    expect(getFlowThemePreset()).toBe("flow");
    broadcast("light");
    expect(getFlowThemePreset()).toBe("flow");
  });

  it("ignores messages with an invalid mode value", () => {
    initFlowTheme("light");
    broadcast("light", "warm-editorial");
    broadcast("sepia", "nordic-paper");
    expect(getFlowMode()).toBe("light");
    expect(getFlowTheme()).toBe("light");
    expect(getFlowThemePreset()).toBe("warm-editorial");
  });

  it("lockToDark keeps dark mode while following host preset broadcasts", () => {
    document.documentElement.setAttribute(
      "data-theme-preset",
      "warm-editorial",
    );
    expect(initFlowTheme("light", { lockToDark: true })).toBe("dark");
    expect(getFlowMode()).toBe("dark");
    expect(getFlowTheme()).toBe("dark");
    expect(getFlowThemePreset()).toBe("warm-editorial");
    broadcast("evening", "nordic-paper");
    expect(getFlowTheme()).toBe("dark");
    expect(getFlowThemePreset()).toBe("nordic-paper");
    broadcast("light");
    expect(getFlowTheme()).toBe("dark");
    expect(getFlowThemePreset()).toBe("nordic-paper");
  });

  describe("initVsCodeTheme", () => {
    afterEach(() => {
      document.body.className = "";
    });

    it("maps the VS Code body class to light/dark and follows changes", async () => {
      document.body.className = "vscode-dark";
      document.documentElement.setAttribute(
        "data-theme-preset",
        "obsidian-craft",
      );
      const stop = initVsCodeTheme();
      expect(getFlowMode()).toBe("dark");
      expect(getFlowTheme()).toBe("dark");
      expect(getFlowThemePreset()).toBe("obsidian-craft");

      document.body.className = "vscode-light";
      await Promise.resolve();
      expect(getFlowMode()).toBe("light");
      expect(getFlowTheme()).toBe("light");
      expect(getFlowThemePreset()).toBe("obsidian-craft");

      document.body.className = "vscode-high-contrast";
      await Promise.resolve();
      expect(getFlowTheme()).toBe("dark");

      document.body.className =
        "vscode-high-contrast vscode-high-contrast-light";
      await Promise.resolve();
      expect(getFlowTheme()).toBe("light");
      stop();
    });
  });
});
