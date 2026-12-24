/** @jest-environment jsdom */

import { renderToStaticMarkup } from "react-dom/server";
import {
  SettingRow,
  settingRowStatusState,
} from "../../../webview/components/SettingRow";

const html = (props: Partial<React.ComponentProps<typeof SettingRow>> = {}) =>
  renderToStaticMarkup(
    <SettingRow label="Theme" description="Colour scheme" {...props}>
      <select />
    </SettingRow>,
  );

describe("settingRowStatusState", () => {
  it("maps acks to inline status states", () => {
    expect(settingRowStatusState(undefined, undefined)).toEqual({
      state: "idle",
    });
    expect(settingRowStatusState({ state: "saved" }, undefined)).toEqual({
      state: "saved",
    });
    expect(
      settingRowStatusState(
        { state: "error", message: "disk full" },
        undefined,
      ),
    ).toEqual({ state: "error", message: "disk full" });
  });

  it("lets a validation message win over the write result", () => {
    expect(
      settingRowStatusState({ state: "saved" }, "Enter a number."),
    ).toEqual({ state: "error", message: "Enter a number." });
  });
});

describe("SettingRow", () => {
  it("renders label, description and the control", () => {
    const out = html();
    expect(out).toContain("Theme");
    expect(out).toContain("Colour scheme");
    expect(out).toContain("<select");
  });

  it("shows the Saved tick under status-<key>", () => {
    const out = html({ settingKey: "theme", status: { state: "saved" } });
    expect(out).toContain('data-testid="status-theme"');
    expect(out).toContain("ui-inline-status-saved");
    expect(out).toContain("Saved");
  });

  it("shows the inline error as an alert", () => {
    const out = html({
      settingKey: "theme",
      status: { state: "error", message: "disk full" },
    });
    expect(out).toContain("ui-inline-status-error");
    expect(out).toContain('role="alert"');
    expect(out).toContain("disk full");
  });

  it("uses error-<key> for validation messages", () => {
    const out = html({
      settingKey: "n",
      validationError: "Must be at least 1.",
    });
    expect(out).toContain('data-testid="error-n"');
    expect(out).toContain("Must be at least 1.");
  });

  it("renders no message when idle", () => {
    const out = html({ settingKey: "theme" });
    expect(out).toContain("ui-inline-status-idle");
    expect(out).not.toContain("Saved");
  });

  it("shows reset only when modified and a handler exists", () => {
    expect(html({ modified: false, onReset: () => {} })).not.toContain("Reset");
    expect(html({ modified: true })).not.toContain("Reset");
    const out = html({ modified: true, onReset: () => {} });
    expect(out).toContain('aria-label="Reset Theme to default"');
    expect(out).toContain("codicon-discard");
  });

  it("renders the workspace-override badge slot", () => {
    expect(html()).not.toContain("Modified in Workspace");
    const out = html({ workspaceOverride: true });
    expect(out).toContain("ui-badge");
    expect(out).toContain("Modified in Workspace");
  });

  it("names the scope in the override tooltip and offers a reset when asked", () => {
    const workspace = html({
      workspaceOverride: true,
      workspaceOverrideScope: "workspace",
    });
    expect(workspace).toContain("This workspace stores its own value");
    const folder = html({
      workspaceOverride: true,
      workspaceOverrideScope: "workspaceFolder",
    });
    expect(folder).toContain("This workspace folder stores its own value");
    expect(workspace).not.toContain("Reset workspace override");
    const withReset = html({
      workspaceOverride: true,
      onResetWorkspaceOverride: () => {},
    });
    expect(withReset).toContain("Reset workspace override");
    expect(withReset).toContain(
      'aria-label="Reset workspace override for Theme"',
    );
  });

  it("shows the overriding value with an Edit action, and nothing without an override", () => {
    const out = html({
      workspaceOverride: true,
      workspaceOverrideValue: "ollama",
      onEditWorkspaceOverride: () => {},
    });
    expect(out).toContain("Workspace value");
    expect(out).toContain("<code>ollama</code>");
    expect(out).toContain('aria-label="Edit workspace value for Theme"');
    const none = html({ workspaceOverrideValue: "ollama" });
    expect(none).not.toContain("Workspace value");
  });

  it("exposes the setting key for deep links", () => {
    expect(html({ settingKey: "theme" })).toContain('data-setting-key="theme"');
  });

  it("explains why a control is disabled", () => {
    const out = html({ disabledReason: "Needs the indexer enabled" });
    expect(out).toContain("Needs the indexer enabled");
    expect(out).toContain("ui-setting-row-disabled");
  });

  it("links the label to its control when controlId is given", () => {
    expect(html({ controlId: "c1" })).toContain(
      '<label class="ui-setting-row-label" for="c1"',
    );
  });
});
