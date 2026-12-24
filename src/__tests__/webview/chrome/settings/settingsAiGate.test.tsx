/** @jest-environment jsdom */

/**
 * Settings pages behind the AI switch (spec 124 FR-014): the Quick prompts
 * page shows an empty state that opens AI settings, and "Name extracted
 * tables with AI" is disabled with a reason, while the text provider is
 * Disabled. Availability comes from the provider settings the page holds.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { SettingsPageRenderer } from "../../../../webview/chrome/settings/SettingsPageRenderer";
import {
  importPage,
  quickPromptsPage,
  type PageDef,
} from "../../../../webview/settings/settingsPageDefs";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const NAMING_REASON = "Needs an AI provider. Choose one in AI.";

describe("Settings pages with the AI switch", () => {
  let container: HTMLDivElement;
  let root: Root;
  const onNavigate = jest.fn();

  const render = (page: PageDef, settings: Record<string, unknown>) =>
    act(() =>
      root.render(
        <SettingsPageRenderer
          page={page}
          settings={settings}
          onUpdateSetting={jest.fn()}
          onBrowsePath={jest.fn()}
          onAction={jest.fn()}
          onRunDoctorChecks={jest.fn()}
          onNavigate={onNavigate}
          quickPrompts={[]}
          onQuickPromptsSave={jest.fn()}
        />,
      ),
    );

  beforeEach(() => {
    onNavigate.mockClear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const namingRow = () =>
    container.querySelector<HTMLElement>(
      '[data-testid="setting-paste.aiNameExtractedTables"]',
    );
  const namingSwitch = () =>
    namingRow()?.querySelector<HTMLInputElement>("input");

  it("disables Name extracted tables with AI, with its reason, while text AI is off", () => {
    render(importPage, {
      aiConnection: "disabled",
      "paste.extractNestedTables": true,
    });
    expect(namingRow()?.textContent).toContain(NAMING_REASON);
    expect(namingSwitch()?.disabled).toBe(true);
  });

  it("enables Name extracted tables with AI once a provider is chosen", () => {
    render(importPage, {
      aiConnection: "ideAgent",
      "paste.extractNestedTables": true,
    });
    expect(namingRow()?.textContent).not.toContain(NAMING_REASON);
    expect(namingSwitch()?.disabled).toBe(false);
  });

  it("shows the Quick prompts empty state with Open AI settings while text AI is off", () => {
    render(quickPromptsPage, { aiConnection: "disabled" });
    expect(
      container.querySelector('[data-testid="quick-prompts-ai-off"]'),
    ).not.toBeNull();
    const open = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent === "Open AI settings",
    );
    act(() => open!.click());
    expect(onNavigate).toHaveBeenCalledWith("ai");
  });

  it("shows the Quick prompts manager while text AI is on", () => {
    render(quickPromptsPage, { aiConnection: "ollama" });
    expect(
      container.querySelector('[data-testid="quick-prompts-ai-off"]'),
    ).toBeNull();
  });
});
