/** @jest-environment jsdom */

/**
 * Quick prompts manager: list, filter, reorder, enable, editor validation,
 * confirmations and the host results shown inline. Mounted with
 * react-dom/client + act because the assertions need real click handlers.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QuickPromptsSection } from "../../../../../webview/chrome/settings/pages/QuickPromptsSection";
import { SettingsDirtyProvider } from "../../../../../webview/chrome/settings/settingsDirtyGuard";
import { MessageType } from "../../../../../shared/messageTypes";
import type { QuickPrompt } from "../../../../../shared/quickPromptsModel";
import { showCodiconPickerWithCallback } from "../../../../../webview/utils/codiconPicker";
import { installDialogPolyfill } from "../../../../helpers/dialogPolyfill";

installDialogPolyfill();

jest.mock("../../../../../webview/utils/codiconPicker", () => ({
  ...jest.requireActual("../../../../../webview/utils/codiconPicker"),
  showCodiconPickerWithCallback: jest.fn(),
}));

const pickerMock = showCodiconPickerWithCallback as jest.MockedFunction<
  typeof showCodiconPickerWithCallback
>;

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const make = (
  name: string,
  scope: QuickPrompt["scope"] = "document",
  extra: Partial<QuickPrompt> = {},
): QuickPrompt => ({
  name,
  prompt: `Instruction for ${name}`,
  systemPrompt: "",
  icon: "sparkle",
  scope,
  ...extra,
});

const SUMMARIZE = make("Summarize");
const SHORTEN = make("Shorten", "selection");
const CUSTOM = make("My prompt");

describe("QuickPromptsSection", () => {
  let container: HTMLDivElement;
  let root: Root;
  const onSave = jest.fn();
  const onImport = jest.fn();
  const onExport = jest.fn();
  const onReset = jest.fn();
  const onReload = jest.fn();

  const flush = () => act(async () => undefined);
  const click = (el: Element | null | undefined) =>
    act(() => (el as HTMLElement).click());
  const post = (data: unknown) =>
    act(async () => {
      window.dispatchEvent(new MessageEvent("message", { data }));
    });
  const result = (extra: Record<string, unknown>) =>
    post({ type: MessageType.QUICK_PROMPTS_RESULT, ...extra });

  const render = (
    prompts: QuickPrompt[] | undefined,
    reportDirty: (dirty: boolean) => void = () => {},
  ) =>
    act(() =>
      root.render(
        <SettingsDirtyProvider value={reportDirty}>
          <QuickPromptsSection
            prompts={prompts}
            onSave={onSave}
            onImport={onImport}
            onExport={onExport}
            onReset={onReset}
            onReload={onReload}
          />
        </SettingsDirtyProvider>,
      ),
    );

  const cards = () =>
    Array.from(
      container.querySelectorAll<HTMLElement>(
        '[data-testid="quick-prompt-card"]',
      ),
    );
  const card = (name: string) => cards().find((c) => c.dataset.name === name)!;
  const buttonIn = (scope: ParentNode, label: string) =>
    scope.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
  const labelOf = (b: HTMLElement) =>
    Array.from(b.childNodes)
      .filter(
        (n) =>
          !(n instanceof HTMLElement && n.classList.contains("ui-button-hint")),
      )
      .map((n) => n.textContent)
      .join("");
  const buttonByText = (label: string) =>
    Array.from(container.querySelectorAll("button")).find(
      (b) => labelOf(b) === label,
    )!;
  const dialogButton = (label: string) =>
    Array.from(
      document.querySelectorAll<HTMLButtonElement>(".ui-dialog .ui-button"),
    ).find((b) => b.textContent === label)!;
  const dialogText = () =>
    document.querySelector(".ui-dialog")?.textContent ?? "";
  const menuItem = (label: string) =>
    Array.from(
      document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ).find((i) => i.textContent?.startsWith(label))!;
  const openMenu = (label: string) => click(buttonIn(document.body, label));

  const setValue = (
    el: HTMLInputElement | HTMLTextAreaElement,
    value: string,
  ) => {
    const proto =
      el instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")!.set!;
    act(() => {
      setter.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };
  const nameInput = () =>
    container.querySelector<HTMLInputElement>(
      '[data-testid="quick-prompt-name"]',
    )!;
  const textInput = () =>
    container.querySelector<HTMLTextAreaElement>(
      '[data-testid="quick-prompt-text"]',
    )!;
  const blur = (el: HTMLElement) =>
    act(() => {
      el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });
  const pressEscape = (el: HTMLElement) =>
    act(() => {
      el.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });

  beforeEach(() => {
    jest.clearAllMocks();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    document.querySelectorAll("dialog").forEach((o) => o.remove());
    jest.useRealTimers();
  });

  describe("AI turned off", () => {
    const renderOff = (onOpenAiSettings = jest.fn()) =>
      act(() =>
        root.render(
          <SettingsDirtyProvider value={() => {}}>
            <QuickPromptsSection
              prompts={[SUMMARIZE, SHORTEN]}
              onSave={onSave}
              onImport={onImport}
              onExport={onExport}
              onReset={onReset}
              onReload={onReload}
              aiEnabled={false}
              onOpenAiSettings={onOpenAiSettings}
            />
          </SettingsDirtyProvider>,
        ),
      );

    it("shows the AI-off empty state instead of the prompts", () => {
      renderOff();
      const empty = container.querySelector(".ui-empty-state");
      expect(empty?.textContent).toContain("AI is turned off");
      expect(empty?.textContent).toContain(
        "Quick prompts run on the AI provider. Choose one to create and use prompts.",
      );
      expect(cards()).toHaveLength(0);
      expect(
        Array.from(container.querySelectorAll("button")).some(
          (b) => b.textContent === "New prompt",
        ),
      ).toBe(false);
    });

    it("opens AI settings from the empty state", () => {
      const onOpenAiSettings = jest.fn();
      renderOff(onOpenAiSettings);
      click(buttonByText("Open AI settings"));
      expect(onOpenAiSettings).toHaveBeenCalledTimes(1);
    });

    it("lists the prompts again once AI is on", () => {
      renderOff();
      render([SUMMARIZE, SHORTEN]);
      expect(cards()).toHaveLength(2);
    });
  });

  describe("states", () => {
    it("shows a loading state until the host answers", async () => {
      render([]);
      expect(container.textContent).toContain("Loading prompts");
      expect(
        container.querySelector('[data-testid="quick-prompt-list"]'),
      ).toBeNull();
      await post({ type: MessageType.QUICK_PROMPTS_DATA, prompts: [] });
      expect(container.textContent).not.toContain("Loading prompts");
    });

    it("shows a load error with Retry when the host fails", async () => {
      render(undefined);
      await result({ action: "load", ok: false, error: "unreadable" });
      const alert = container.querySelector('[role="alert"]')!;
      expect(alert.textContent).toContain("Couldn't load prompts");
      expect(alert.textContent).toContain("unreadable");
      click(buttonByText("Retry"));
      expect(onReload).toHaveBeenCalledTimes(1);
      expect(container.querySelector('[role="alert"]')).toBeNull();
    });

    it("turns a silent host into a load error after a while", async () => {
      jest.useFakeTimers();
      render(undefined);
      await act(async () => {
        jest.advanceTimersByTime(5100);
      });
      expect(container.querySelector('[role="alert"]')?.textContent).toContain(
        "did not respond",
      );
    });

    it("shows an empty state with Create prompt as the one primary", async () => {
      render([]);
      await post({ type: MessageType.QUICK_PROMPTS_DATA, prompts: [] });
      expect(container.textContent).toContain("No quick prompts yet");
      const create = buttonByText("Create prompt");
      expect(create.className).toContain("ui-button-primary");
      expect(container.querySelectorAll(".ui-button-primary")).toHaveLength(1);
      await act(async () => create.click());
      expect(
        container.querySelector('[data-testid="quick-prompt-editor"]'),
      ).not.toBeNull();
    });

    it("keeps the empty state's menu reachable so defaults can be restored", async () => {
      render([]);
      await post({ type: MessageType.QUICK_PROMPTS_DATA, prompts: [] });
      await openMenu("More actions for quick prompts");
      expect(menuItem("Reset to defaults")).toBeTruthy();
    });

    it("lists prompts with badges, count and the enabled switch", () => {
      render([
        SUMMARIZE,
        SHORTEN,
        CUSTOM,
        make("Hidden one", "document", { enabled: false }),
      ]);
      expect(cards()).toHaveLength(4);
      expect(card("Summarize").textContent).toContain("Built-in");
      expect(card("My prompt").textContent).toContain("Custom");
      expect(card("Shorten").textContent).toContain("Selection");
      expect(card("Hidden one").textContent).toContain("Hidden");
      expect(
        card("Hidden one").querySelector<HTMLInputElement>(
          'input[role="switch"]',
        )!.checked,
      ).toBe(false);
      expect(
        container.querySelector('[data-testid="quick-prompt-count"]')
          ?.textContent,
      ).toBe("4 prompts");
    });

    it("uses no literal colours", () => {
      render([SUMMARIZE]);
      expect(container.innerHTML).not.toMatch(/#[0-9a-f]{3,6}\b/i);
      expect(container.innerHTML).not.toContain("style=");
    });
  });

  describe("filter", () => {
    it("filters by text and scope and offers to clear", async () => {
      render([SUMMARIZE, SHORTEN, CUSTOM]);
      setValue(
        container.querySelector<HTMLInputElement>(
          '[data-testid="quick-prompt-search"]',
        )!,
        "short",
      );
      expect(cards().map((c) => c.dataset.name)).toEqual(["Shorten"]);
      expect(
        container.querySelector('[data-testid="quick-prompt-count"]')
          ?.textContent,
      ).toBe("1 of 3 prompts");

      setValue(
        container.querySelector<HTMLInputElement>(
          '[data-testid="quick-prompt-search"]',
        )!,
        "zzz",
      );
      expect(container.textContent).toContain("No prompts match");
      click(buttonByText("Clear filter"));
      expect(cards()).toHaveLength(3);

      click(
        Array.from(
          container.querySelectorAll<HTMLElement>('[role="radio"]'),
        ).find((r) => r.textContent === "Selection"),
      );
      expect(cards().map((c) => c.dataset.name)).toEqual(["Shorten"]);
    });
  });

  describe("reorder and enable", () => {
    it("moves a prompt down and saves the new order", () => {
      render([SUMMARIZE, SHORTEN, CUSTOM]);
      click(buttonIn(card("Summarize"), "Move Summarize down"));
      expect(onSave).toHaveBeenCalledWith([SHORTEN, SUMMARIZE, CUSTOM]);
    });

    it("disables Move up on the first and Move down on the last", () => {
      render([SUMMARIZE, SHORTEN]);
      expect(buttonIn(card("Summarize"), "Move Summarize up").disabled).toBe(
        true,
      );
      expect(buttonIn(card("Shorten"), "Move Shorten down").disabled).toBe(
        true,
      );
      expect(buttonIn(card("Shorten"), "Move Shorten up").disabled).toBe(false);
    });

    it("hides a prompt with its switch and shows the saved tick on success", async () => {
      render([SUMMARIZE]);
      click(card("Summarize").querySelector('input[role="switch"]'));
      expect(onSave).toHaveBeenCalledWith([{ ...SUMMARIZE, enabled: false }]);
      await result({ action: "save", ok: true });
      expect(card("Summarize").textContent).toContain("Saved");
    });

    it("shows a failed list save with Retry that sends the same change again", async () => {
      render([SUMMARIZE, SHORTEN]);
      click(buttonIn(card("Summarize"), "Move Summarize down"));
      await result({ action: "save", ok: false, error: "disk full" });
      const alert = container.querySelector('[role="alert"]')!;
      expect(alert.textContent).toContain("Couldn't save prompts");
      expect(alert.textContent).toContain("disk full");
      onSave.mockClear();
      click(buttonByText("Retry"));
      expect(onSave).toHaveBeenCalledWith([SHORTEN, SUMMARIZE]);
    });
  });

  describe("row actions", () => {
    it("duplicates a prompt from its menu", async () => {
      render([SUMMARIZE, SHORTEN]);
      await openMenu("More actions for Summarize");
      click(menuItem("Duplicate"));
      expect(onSave).toHaveBeenCalledWith([
        SUMMARIZE,
        { ...SUMMARIZE, name: "Summarize copy" },
        SHORTEN,
      ]);
    });

    it("asks before deleting and only saves on confirm", async () => {
      render([SUMMARIZE, CUSTOM]);
      await openMenu("More actions for My prompt");
      expect(menuItem("Delete").className).toContain("ui-menu-item-danger");
      click(menuItem("Delete"));
      await flush();
      expect(document.querySelector(".ui-dialog-title")?.textContent).toBe(
        "Delete prompt?",
      );
      expect(dialogText()).toContain('"My prompt"');
      expect(dialogButton("Delete").className).toContain(
        "ui-button-danger-solid",
      );
      click(dialogButton("Cancel"));
      await flush();
      expect(onSave).not.toHaveBeenCalled();

      await openMenu("More actions for My prompt");
      click(menuItem("Delete"));
      await flush();
      click(dialogButton("Delete"));
      await flush();
      expect(onSave).toHaveBeenCalledWith([SUMMARIZE], "delete");
      await result({ action: "delete", ok: true });
      expect(container.textContent).toContain("Prompt deleted");
    });

    it("tells the user a built-in prompt can be restored", async () => {
      render([SUMMARIZE]);
      await openMenu("More actions for Summarize");
      click(menuItem("Delete"));
      await flush();
      expect(dialogText()).toContain("Reset to defaults brings it back");
    });
  });

  describe("overflow menu", () => {
    it("offers Import, Export and a danger Reset", async () => {
      render([SUMMARIZE]);
      await openMenu("More actions for quick prompts");
      const labels = Array.from(
        document.querySelectorAll('[role="menuitem"]'),
      ).map((i) => i.textContent);
      expect(labels).toEqual(["Import…", "Export…", "Reset to defaults…"]);
      expect(menuItem("Reset").className).toContain("ui-menu-item-danger");
      click(menuItem("Export"));
      expect(onExport).toHaveBeenCalledTimes(1);
    });

    it("imports through the menu", async () => {
      render([SUMMARIZE]);
      await openMenu("More actions for quick prompts");
      click(menuItem("Import"));
      await flush();
      expect(onImport).toHaveBeenCalledTimes(1);
    });

    it("states what is lost and only resets on confirm", async () => {
      render([SUMMARIZE, CUSTOM, make("Another")]);
      await openMenu("More actions for quick prompts");
      click(menuItem("Reset"));
      await flush();
      expect(document.querySelector(".ui-dialog-title")?.textContent).toBe(
        "Reset prompts to defaults?",
      );
      expect(dialogText()).toContain("All 3 prompts");
      expect(dialogText()).toContain("2 custom prompts");
      expect(dialogText()).toContain("cannot be undone");
      click(dialogButton("Cancel"));
      await flush();
      expect(onReset).not.toHaveBeenCalled();

      await openMenu("More actions for quick prompts");
      click(menuItem("Reset"));
      await flush();
      click(dialogButton("Reset prompts"));
      await flush();
      expect(onReset).toHaveBeenCalledTimes(1);
    });

    it("does not offer Reset next to Import and Export as a bare button", () => {
      render([SUMMARIZE]);
      expect(buttonByText("Reset to defaults")).toBeUndefined();
    });
  });

  describe("host results", () => {
    it("shows what an import changed", async () => {
      render([SUMMARIZE]);
      await result({ action: "import", ok: true, added: 2, overwritten: 1 });
      expect(container.textContent).toContain(
        "Prompts imported: 2 added, 1 replaced",
      );
    });

    it("shows a failed import with its reason and a Retry that imports again", async () => {
      render([SUMMARIZE]);
      await result({ action: "import", ok: false, error: "bad json" });
      expect(container.querySelector('[role="alert"]')?.textContent).toContain(
        "bad json",
      );
      click(buttonByText("Retry"));
      expect(onImport).toHaveBeenCalledTimes(1);
    });

    it("shows the exported file and ignores a cancelled export", async () => {
      render([SUMMARIZE]);
      await post({
        type: MessageType.QUICK_PROMPTS_EXPORT_RESULT,
        ok: true,
        path: "/tmp/quick-prompts.json",
      });
      expect(container.textContent).toContain(
        "Prompts exported to quick-prompts.json",
      );
      await post({
        type: MessageType.QUICK_PROMPTS_EXPORT_RESULT,
        ok: false,
        path: null,
      });
      expect(container.querySelector('[role="alert"]')).toBeNull();
    });

    it("shows a reset result", async () => {
      render([SUMMARIZE]);
      await result({ action: "reset", ok: true });
      expect(container.textContent).toContain("Prompts reset to defaults");
    });
  });

  describe("editor", () => {
    const startEdit = async (name = "Summarize") => {
      click(buttonIn(card(name), `Edit ${name}`));
      await flush();
    };

    it('opens the picker with the "quickPrompts" context', async () => {
      render([SUMMARIZE]);
      await startEdit();
      const pick = container.querySelector<HTMLButtonElement>(
        'button[title="Pick icon"]',
      )!;
      click(pick);
      expect(pickerMock).toHaveBeenCalledTimes(1);
      expect(pickerMock.mock.calls[0][0]).toBe(pick);
      expect(pickerMock.mock.calls[0][2]).toBe("quickPrompts");
    });

    it("shows the live length and the placeholders", async () => {
      render([SUMMARIZE]);
      await startEdit();
      expect(
        container.querySelector('[data-testid="quick-prompt-length"]')
          ?.textContent,
      ).toBe(`${SUMMARIZE.prompt.length} characters`);
      setValue(textInput(), "Hello");
      expect(
        container.querySelector('[data-testid="quick-prompt-length"]')
          ?.textContent,
      ).toBe("5 characters");
      expect(
        Array.from(container.querySelectorAll(".ui-field-description"))
          .map((d) => d.textContent)
          .join(" "),
      ).toContain("{{document}}");
    });

    it("explains where the prompt appears for each scope", async () => {
      render([SUMMARIZE]);
      await startEdit();
      expect(container.textContent).toContain("AI menu in the toolbar");
    });

    it("validates name and prompt under their fields", async () => {
      render([SUMMARIZE, SHORTEN]);
      await startEdit();
      setValue(nameInput(), "");
      blur(nameInput());
      expect(container.textContent).toContain("Enter a name for this prompt.");
      setValue(nameInput(), "shorten");
      blur(nameInput());
      expect(container.textContent).toContain(
        'A prompt named "shorten" already exists',
      );
      setValue(textInput(), "  ");
      blur(textInput());
      expect(container.textContent).toContain(
        "Enter the instruction to send to the AI.",
      );
      expect(buttonByText("Save prompt").disabled).toBe(true);
    });

    it("lets a prompt keep its own name", async () => {
      render([SUMMARIZE, SHORTEN]);
      await startEdit();
      setValue(textInput(), "Changed");
      expect(container.textContent).not.toContain("already exists");
      expect(buttonByText("Save prompt").disabled).toBe(false);
    });

    it("offers Discard then Save prompt, Save prompt last", async () => {
      render([SUMMARIZE]);
      await startEdit();
      setValue(nameInput(), "Summarize v2");
      const bar = container.querySelector(".ui-unsaved-bar")!;
      expect(
        Array.from(bar.querySelectorAll("button")).map((b) => b.textContent),
      ).toEqual(["Discard", "Save prompt"]);
    });

    it("keeps Save prompt disabled with a reason until something changes", async () => {
      render([SUMMARIZE]);
      await startEdit();
      const save = buttonByText("Save prompt");
      expect(save.disabled).toBe(true);
      expect(save.title).toBe("Change something to save");
    });

    it("saves the draft, waits for the host, then closes with a saved tick", async () => {
      render([SUMMARIZE, SHORTEN]);
      await startEdit();
      setValue(nameInput(), "  Summarize v2 ");
      click(buttonByText("Save prompt"));
      expect(onSave).toHaveBeenCalledWith([
        { ...SUMMARIZE, name: "Summarize v2" },
        SHORTEN,
      ]);
      expect(
        container.querySelector('[data-testid="quick-prompt-editor"]'),
      ).not.toBeNull();
      expect(buttonByText("Saving…").disabled).toBe(true);
      await result({ action: "save", ok: true });
      expect(
        container.querySelector('[data-testid="quick-prompt-editor"]'),
      ).toBeNull();
      await render([{ ...SUMMARIZE, name: "Summarize v2" }, SHORTEN]);
      expect(card("Summarize v2").textContent).toContain("Saved");
    });

    it("keeps the draft and offers Retry when the save fails", async () => {
      render([SUMMARIZE]);
      await startEdit();
      setValue(nameInput(), "Summarize v2");
      click(buttonByText("Save prompt"));
      await result({ action: "save", ok: false, error: "disk full" });
      const editor = container.querySelector(
        '[data-testid="quick-prompt-editor"]',
      )!;
      expect(editor.querySelector('[role="alert"]')?.textContent).toContain(
        "disk full",
      );
      expect(nameInput().value).toBe("Summarize v2");
      onSave.mockClear();
      click(buttonByText("Retry"));
      expect(onSave).toHaveBeenCalledWith([
        { ...SUMMARIZE, name: "Summarize v2" },
      ]);
    });

    it("creates a prompt and appends it", async () => {
      render([SUMMARIZE]);
      click(buttonByText("New prompt"));
      await flush();
      expect(buttonByText("New prompt").disabled).toBe(true);
      expect(buttonByText("Create prompt").disabled).toBe(true);
      setValue(nameInput(), "Fresh");
      setValue(textInput(), "Do the thing");
      click(buttonByText("Create prompt"));
      expect(onSave).toHaveBeenCalledWith([
        SUMMARIZE,
        {
          name: "Fresh",
          prompt: "Do the thing",
          systemPrompt: "",
          icon: "sparkle",
          scope: "document",
        },
      ]);
    });

    it("asks before discarding a dirty draft on Escape", async () => {
      render([SUMMARIZE]);
      await startEdit();
      setValue(nameInput(), "Summarize v2");
      pressEscape(nameInput());
      await flush();
      expect(document.querySelector(".ui-dialog-title")?.textContent).toBe(
        "Discard changes?",
      );
      click(dialogButton("Cancel"));
      await flush();
      expect(nameInput()).not.toBeNull();

      pressEscape(nameInput());
      await flush();
      click(dialogButton("Discard"));
      await flush();
      expect(
        container.querySelector('[data-testid="quick-prompt-name"]'),
      ).toBeNull();
    });

    it("closes a clean editor on Escape without asking", async () => {
      render([SUMMARIZE]);
      await startEdit();
      pressEscape(nameInput());
      await flush();
      expect(document.querySelector("dialog[open]")).toBeNull();
      expect(
        container.querySelector('[data-testid="quick-prompt-name"]'),
      ).toBeNull();
    });

    it("Discard closes the editor without a second prompt", async () => {
      render([SUMMARIZE]);
      await startEdit();
      setValue(nameInput(), "Summarize v2");
      click(buttonByText("Discard"));
      await flush();
      expect(document.querySelector("dialog[open]")).toBeNull();
      expect(container.querySelector(".ui-unsaved-bar")).toBeNull();
    });

    it("asks before opening another prompt while a draft is dirty", async () => {
      render([SUMMARIZE, SHORTEN]);
      await startEdit();
      setValue(nameInput(), "Summarize v2");
      click(buttonIn(card("Shorten"), "Edit Shorten"));
      await flush();
      expect(document.querySelector(".ui-dialog-title")?.textContent).toBe(
        "Discard changes?",
      );
      click(dialogButton("Discard"));
      await flush();
      expect(nameInput().value).toBe("Shorten");
    });

    it("reports a dirty draft to the Settings navigation guard", async () => {
      const report = jest.fn();
      render([SUMMARIZE], report);
      await startEdit();
      expect(report).toHaveBeenLastCalledWith(false);
      setValue(nameInput(), "Summarize v2");
      expect(report).toHaveBeenLastCalledWith(true);
      click(buttonByText("Discard"));
      await flush();
      expect(report).toHaveBeenLastCalledWith(false);
    });

    it("closes the editor when its prompt disappears", async () => {
      render([SUMMARIZE, SHORTEN]);
      await startEdit();
      await render([SHORTEN]);
      expect(
        container.querySelector('[data-testid="quick-prompt-editor"]'),
      ).toBeNull();
    });
  });
});
