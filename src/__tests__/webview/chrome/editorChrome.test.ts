/** @jest-environment jsdom */
import type { Editor } from "@tiptap/core";
import { createEditorStatusbar } from "../../../webview/chrome/editorStatusbar";
import { createEditorTitlebar } from "../../../webview/chrome/editorTitlebar";
import { setDocumentIdentity } from "../../../webview/core/documentIdentity";
import { emitExtensionEvent } from "../../../webview/core/extensionEventBus";
import { applyFlowMode } from "../../../webview/shared/flowTheme";
import { FLOW_THEME_PICKER_OPTIONS } from "../../../shared/flowThemePresets";
import { MessageType } from "../../../shared/messageTypes";
import type { FlowStatusbarSnapshot } from "../../../shared/flowStatusbar";

describe("editor titlebar", () => {
  beforeEach(() => {
    document.body.replaceChildren();
    window.__docDirty = false;
    window.__editorDocumentFsPath = "/workspace/docs/payments-onboarding.md";
    setDocumentIdentity({ documentName: "", documentSubtitle: "" });
  });

  afterEach(() => {
    window.__docDirty = false;
    delete window.__editorDocumentFsPath;
  });

  it("shows identity, the unsaved pill and working titlebar actions", () => {
    setDocumentIdentity({
      documentName: "payments-onboarding.md",
      documentSubtitle: "payments-project / docs",
    });
    const onSettings = jest.fn();
    const onSearch = jest.fn();
    const controller = createEditorTitlebar({ onSettings, onSearch });
    document.body.append(controller.el);

    expect(controller.el.querySelector(".flow-doc-name")?.textContent).toBe(
      "payments-onboarding.md",
    );
    expect(controller.el.querySelector(".flow-doc-sub")?.textContent).toBe(
      "payments-project / docs",
    );
    const unsaved = controller.el.querySelector(".flow-unsaved") as HTMLElement;
    expect(unsaved.hidden).toBe(true);
    emitExtensionEvent("documentDirtyChange", { dirty: true });
    expect(unsaved.hidden).toBe(false);
    emitExtensionEvent("documentDirtyChange", { dirty: false });
    expect(unsaved.hidden).toBe(true);

    const search = controller.el.querySelector(
      ".flow-cmd-search",
    ) as HTMLButtonElement;
    expect(search.textContent).toContain("Search notes and commands");
    search.click();
    expect(onSearch).toHaveBeenCalledTimes(1);

    controller.el
      .querySelector<HTMLButtonElement>('[aria-label="Settings"]')
      ?.click();
    expect(onSettings).toHaveBeenCalledTimes(1);

    expect(
      controller.el.querySelector('[aria-label="Notifications"]'),
    ).toBeNull();
    expect(document.body.textContent).not.toContain("No new notifications");
    controller.destroy();
  });
});

function sendSnapshot(snapshot: FlowStatusbarSnapshot): void {
  window.dispatchEvent(
    new MessageEvent("message", {
      data: { type: MessageType.FLOW_STATUS_UPDATE, snapshot },
    }),
  );
}

describe("editor statusbar", () => {
  let posted: Array<Record<string, unknown>>;

  beforeEach(() => {
    document.body.replaceChildren();
    applyFlowMode("light", "flow");
    posted = [];
    window.vscode = {
      postMessage: (message: Record<string, unknown>) => posted.push(message),
    } as unknown as NonNullable<Window["vscode"]>;
  });

  afterEach(() => {
    delete window.vscode;
  });

  it("renders per-document values and updates from the editor state", () => {
    const controller = createEditorStatusbar();
    document.body.append(controller.el);

    controller.update({ diagrams: 1, line: 18, column: 42 });
    expect(controller.el.textContent).toContain("1 diagram");
    expect(controller.el.textContent).toContain("Ln 18, Col 42");
    expect(controller.el.textContent).toContain("Spaces: 2");
    expect(controller.el.textContent).toContain("UTF-8");

    const editor = {
      state: {
        selection: { from: 5 },
        doc: { textBetween: () => "line one\nline two" },
      },
      storage: { characterCount: { words: () => 42 } },
    } as unknown as Editor;
    const state = {} as never;
    controller.updateFromEditor(editor, state);
    expect(controller.el.textContent).toContain("0 diagrams");
    expect(controller.el.textContent).toContain("Ln 2, Col 9");
  });

  it("counts every embed card and explains the count when clicked", () => {
    const controller = createEditorStatusbar();
    document.body.append(controller.el);
    for (let i = 0; i < 3; i++) {
      const card = document.createElement("div");
      card.className = "ui-embed-card";
      document.body.append(card);
    }
    const editor = {
      state: {
        selection: { from: 1 },
        doc: { textBetween: () => "hello" },
      },
      storage: { characterCount: { words: () => 1 } },
    } as unknown as Editor;
    controller.updateFromEditor(editor, {} as never);
    expect(controller.el.textContent).toContain("3 diagrams");
    controller.el
      .querySelector<HTMLButtonElement>(".flow-status-diagrams")!
      .click();
    expect(posted).toContainEqual(
      expect.objectContaining({
        type: MessageType.SHOW_STATUS,
        message: expect.stringContaining("3 diagrams"),
      }),
    );
    expect(
      posted.find((m) => m.type === MessageType.SHOW_STATUS)?.message,
    ).toContain("remove embeds");
  });

  it("renders shared host status items, runs their commands and toggles mode with one button", () => {
    const controller = createEditorStatusbar();
    document.body.append(controller.el);
    const modeToggle = controller.el.querySelector<HTMLButtonElement>(
      ".flow-status-mode-toggle",
    )!;
    expect(
      controller.el.querySelectorAll(".flow-status-mode-toggle"),
    ).toHaveLength(1);
    expect(controller.el.querySelector('[aria-label="Color mode"]')).toBeNull();
    expect(modeToggle.getAttribute("aria-label")).toBe(
      "Switch to Evening mode",
    );
    expect(modeToggle.querySelector(".codicon-sun")).not.toBeNull();
    expect(modeToggle.querySelector(".codicon-sun-horizon")).toBeNull();

    sendSnapshot({
      items: {
        "flow.status.graph": {
          visible: true,
          text: "$(warning) 2 broken links",
          tooltip: "**Graph** — 2 broken links",
          command: { command: "flow.linkHealth.showIssues" },
          background: "statusBarItem.warningBackground",
        },
        "flow.status.writing": {
          visible: true,
          text: "$(pencil) 279 words",
          tooltip: "**Writing** — 279 words",
          command: { command: "flow.showDetailedStats" },
        },
      },
      flash: { id: 1, message: "Saved to Git", command: "flow.flow.showLog" },
    });

    const hostItems = controller.el.querySelectorAll<HTMLButtonElement>(
      ".flow-status-host-item",
    );
    expect(hostItems).toHaveLength(2);
    expect(hostItems[0].textContent).toContain("2 broken links");
    expect(hostItems[0].dataset.tone).toBe("warning");
    expect(hostItems[1].textContent).toContain("279 words");
    expect(
      controller.el.querySelector(".flow-status-flash")?.textContent,
    ).toContain("Saved to Git");

    hostItems[0].click();
    expect(posted).toContainEqual({
      type: MessageType.RUN_HOST_COMMAND,
      command: "flow.linkHealth.showIssues",
    });
    controller.el
      .querySelector<HTMLButtonElement>(".flow-status-flash")!
      .click();
    expect(posted).toContainEqual({
      type: MessageType.RUN_HOST_COMMAND,
      command: "flow.flow.showLog",
    });

    modeToggle.click();
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(document.documentElement.getAttribute("data-flow-mode")).toBe(
      "evening",
    );
    expect(modeToggle.getAttribute("aria-label")).toBe("Switch to Night mode");
    expect(modeToggle.dataset.nextMode).toBe("dark");
    expect(modeToggle.querySelector(".codicon-sun-horizon")).not.toBeNull();
    expect(posted).toContainEqual({
      type: MessageType.UPDATE_SETTING,
      key: "flow.theme",
      value: "evening",
    });

    modeToggle.click();
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(document.documentElement.getAttribute("data-flow-mode")).toBe(
      "dark",
    );
    expect(modeToggle.getAttribute("aria-label")).toBe(
      "Switch to Daylight mode",
    );
    expect(modeToggle.dataset.nextMode).toBe("light");
    expect(modeToggle.querySelector(".codicon-moon")).not.toBeNull();
    expect(posted).toContainEqual({
      type: MessageType.UPDATE_SETTING,
      key: "flow.theme",
      value: "dark",
    });

    modeToggle.click();
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(document.documentElement.getAttribute("data-flow-mode")).toBe(
      "light",
    );
    expect(modeToggle.getAttribute("aria-label")).toBe(
      "Switch to Evening mode",
    );
    expect(modeToggle.dataset.nextMode).toBe("evening");
    expect(modeToggle.querySelector(".codicon-sun")).not.toBeNull();
    expect(posted).toContainEqual({
      type: MessageType.UPDATE_SETTING,
      key: "flow.theme",
      value: "light",
    });
  });

  it("shows tooltip command links that run through the host allow-list", () => {
    jest.useFakeTimers();
    try {
      const controller = createEditorStatusbar();
      document.body.append(controller.el);
      sendSnapshot({
        items: {
          "flow.status.graph": {
            visible: false,
            text: "",
            tooltip: "",
          },
          "flow.status.writing": {
            visible: true,
            text: "$(pencil) 279 words $(sparkle)",
            tooltip:
              "**Writing** — 279 words\n\n[Add Markdown skill](command:flow.agentMarkdown.addSkill?%5B%22flow-markdown%22%5D)",
            command: { command: "flow.showDetailedStats" },
          },
          "flow.status.updates": {
            visible: false,
            text: "",
            tooltip: "",
          },
        },
      });
      const writing = controller.el.querySelector<HTMLButtonElement>(
        '[data-status-id="flow.status.writing"]',
      )!;
      writing.dispatchEvent(new MouseEvent("mouseenter"));
      jest.advanceTimersByTime(200);
      const link = document.querySelector<HTMLButtonElement>(
        ".flow-status-tip-link",
      );
      expect(link?.textContent).toBe("Add Markdown skill");
      link!.click();
      expect(posted).toContainEqual({
        type: MessageType.RUN_HOST_COMMAND,
        command: "flow.agentMarkdown.addSkill",
        args: ["flow-markdown"],
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it("shows the active theme name and follows theme updates", () => {
    const controller = createEditorStatusbar();
    document.body.append(controller.el);
    const themeButton =
      controller.el.querySelector<HTMLButtonElement>(".flow-status-theme");
    expect(themeButton?.textContent).toContain("Flow");
    expect(themeButton?.getAttribute("aria-label")).toBe("Theme: Flow");

    applyFlowMode("dark", "rose-lumiere");
    expect(themeButton?.textContent).toContain("Rosé Lumière");
    expect(themeButton?.getAttribute("aria-label")).toBe("Theme: Rosé Lumière");
    expect(
      controller.el
        .querySelector(".flow-status-mode-toggle")
        ?.getAttribute("aria-label"),
    ).toBe("Switch to Daylight mode");

    applyFlowMode("light", "lavender-atelier");
    expect(themeButton?.textContent).toContain("Lavender Atelier");
    expect(
      controller.el
        .querySelector(".flow-status-mode-toggle")
        ?.getAttribute("aria-label"),
    ).toBe("Switch to Evening mode");

    applyFlowMode("evening", "lavender-atelier");
    expect(
      controller.el
        .querySelector(".flow-status-mode-toggle")
        ?.getAttribute("aria-label"),
    ).toBe("Switch to Night mode");
    expect((controller.el as HTMLElement).dataset.themeMode).toBe("evening");
  });

  it("opens a swatch grid, applies a theme card and persists through updateSetting", () => {
    const controller = createEditorStatusbar();
    document.body.append(controller.el);
    const themeButton =
      controller.el.querySelector<HTMLButtonElement>(".flow-status-theme")!;

    themeButton.click();
    const picker = document.querySelector<HTMLElement>(".flow-theme-picker")!;
    expect(picker.dataset.open).toBe("true");
    const cards = Array.from(
      picker.querySelectorAll<HTMLButtonElement>(".flow-theme-card"),
    );
    expect(cards).toHaveLength(FLOW_THEME_PICKER_OPTIONS.length);
    expect(cards[0].dataset.themePreset).toBe("flow");
    expect(cards[0].getAttribute("aria-checked")).toBe("true");
    expect(
      cards.every(
        (card) =>
          card.querySelectorAll(".flow-theme-swatch-part").length === 4 &&
          card.querySelector(".flow-theme-card-name")?.textContent?.length,
      ),
    ).toBe(true);

    const rose = picker.querySelector<HTMLButtonElement>(
      '[data-theme-preset="rose-lumiere"]',
    )!;
    rose.click();
    expect(posted).toContainEqual({
      type: MessageType.UPDATE_SETTING,
      key: "flow.themePreset",
      value: "rose-lumiere",
    });
    expect(document.documentElement.getAttribute("data-theme-preset")).toBe(
      "rose-lumiere",
    );
    expect(picker.dataset.open).not.toBe("true");
    expect(themeButton.textContent).toContain("Rosé Lumière");
    expect(document.activeElement).toBe(themeButton);
  });

  it("navigates the theme grid with arrow keys and closes on Escape or outside press", () => {
    const controller = createEditorStatusbar();
    document.body.append(controller.el);
    const themeButton =
      controller.el.querySelector<HTMLButtonElement>(".flow-status-theme")!;
    themeButton.click();
    const picker = document.querySelector<HTMLElement>(".flow-theme-picker")!;
    const cards = Array.from(
      picker.querySelectorAll<HTMLButtonElement>(".flow-theme-card"),
    );
    expect(document.activeElement).toBe(cards[0]);

    cards[0].dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
    expect(document.activeElement).toBe(cards[1]);
    cards[1].dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
    );
    expect(document.activeElement).toBe(cards[3]);
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "End", bubbles: true }),
    );
    expect(document.activeElement).toBe(cards[cards.length - 1]);
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Home", bubbles: true }),
    );
    expect(document.activeElement).toBe(cards[0]);

    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    expect(picker.dataset.open).not.toBe("true");
    expect(document.activeElement).toBe(themeButton);

    themeButton.click();
    expect(picker.dataset.open).toBe("true");
    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    expect(picker.dataset.open).not.toBe("true");
  });
});
