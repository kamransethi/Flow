/** @jest-environment jsdom */

import { act } from "react";
import { createRoot } from "react-dom/client";
import { MoreSettingsSection } from "../../../webview/chrome/settings/MoreSettingsSection";
import { SETTINGS_REGISTRY } from "../../../config/settingsRegistry";

const KEY = "linkGuardian.ignore";
const defaultText = String(
  SETTINGS_REGISTRY.find((e) => e.key === KEY)?.default,
);

function mount(
  settings: Record<string, unknown>,
  onUpdateSetting: (key: string, value: unknown) => void,
) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => {
    root.render(
      <MoreSettingsSection
        pageId="indexer"
        settings={settings}
        onUpdateSetting={onUpdateSetting}
      />,
    );
  });
  return { host, root };
}

describe("Link Guardian ignore row (spec 155)", () => {
  it("shows a multi-line field bound to linkGuardian.ignore with the default text", () => {
    const { host, root } = mount({}, () => {});
    const field = host.querySelector(
      `[data-testid="setting-${KEY}"] textarea`,
    ) as HTMLTextAreaElement | null;
    expect(field).not.toBeNull();
    expect(field?.value).toBe(defaultText);
    expect(defaultText).toContain("docs/site/");
    act(() => root.unmount());
  });

  it("shows the stored value and posts the settings update on blur", () => {
    const onUpdate = jest.fn();
    const { host, root } = mount({ [KEY]: "notes/\n" }, onUpdate);
    const field = host.querySelector("textarea") as HTMLTextAreaElement;
    expect(field.value).toBe("notes/\n");
    const setter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    )?.set;
    act(() => {
      setter?.call(field, "notes/\ndrafts/");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => {
      field.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });
    expect(onUpdate).toHaveBeenCalledWith(KEY, "notes/\ndrafts/");
    act(() => root.unmount());
  });
});
