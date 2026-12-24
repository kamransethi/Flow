/** @jest-environment jsdom */

import { renderToStaticMarkup } from "react-dom/server";
import {
  applyUpdateResult,
  clearSettingStatus,
  differsFromDefault,
  normalizeSettingKey,
  parseNumberInput,
} from "../../../../webview/chrome/settings/settingStatus";
import { SettingsPageRenderer } from "../../../../webview/chrome/settings/SettingsPageRenderer";
import type { PageDef } from "../../../../webview/settings/settingsPageDefs";

describe("settingStatus", () => {
  it("records a saved tick and an error per bare key", () => {
    let map = applyUpdateResult({}, { key: "flow.themeOverride", ok: true });
    expect(map).toEqual({ themeOverride: { state: "saved" } });
    map = applyUpdateResult(map, {
      key: "tocMaxDepth",
      ok: false,
      error: "nope",
    });
    expect(map.tocMaxDepth).toEqual({ state: "error", message: "nope" });
    expect(
      clearSettingStatus(map, "themeOverride").themeOverride,
    ).toBeUndefined();
    expect(normalizeSettingKey("a.b")).toBe("a.b");
  });

  it("falls back to a generic message when the host gives none", () => {
    const map = applyUpdateResult({}, { key: "x", ok: false });
    expect(map.x).toEqual({
      state: "error",
      message: "Could not save this setting.",
    });
  });
});

describe("parseNumberInput", () => {
  // Regression (S-14): an emptied number field wrote NaN to settings.
  it("rejects an emptied field instead of producing NaN", () => {
    const r = parseNumberInput("", { min: 1, max: 6 });
    expect(r.ok).toBe(false);
  });

  it("rejects non-numeric and out-of-range values", () => {
    expect(parseNumberInput("abc", {}).ok).toBe(false);
    expect(parseNumberInput("0", { min: 1 }).ok).toBe(false);
    expect(parseNumberInput("9", { max: 6 }).ok).toBe(false);
  });

  it("accepts a valid number", () => {
    expect(parseNumberInput("3", { min: 1, max: 6 })).toEqual({
      ok: true,
      value: 3,
    });
  });
});

describe("differsFromDefault", () => {
  it("is false for unset values, matching values and non-resettable types", () => {
    expect(
      differsFromDefault(undefined, { type: "toggle", default: true }),
    ).toBe(false);
    expect(differsFromDefault(true, { type: "toggle", default: true })).toBe(
      false,
    );
    expect(differsFromDefault("x", { type: "readonly", default: "y" })).toBe(
      false,
    );
    expect(differsFromDefault("x", { type: "text" })).toBe(false);
  });

  it("is true when the value differs from the default", () => {
    expect(differsFromDefault(false, { type: "toggle", default: true })).toBe(
      true,
    );
    expect(differsFromDefault(3, { type: "number", default: 2 })).toBe(true);
    expect(differsFromDefault("", { type: "text", default: "a" })).toBe(true);
  });
});

describe("SettingsPageRenderer status wiring", () => {
  const noop = () => {};
  const page: PageDef = {
    id: "t",
    label: "T",
    icon: "x",
    title: "T",
    description: "",
    groups: [
      {
        title: "G",
        items: [
          { key: "a", label: "A toggle", description: "", type: "toggle" },
          { key: "n", label: "A number", description: "", type: "number" },
          {
            key: "ollamaEndpoint",
            label: "Endpoint",
            description: "",
            type: "text",
            format: "url",
          },
        ],
      },
    ],
  };

  function render(
    settings: Record<string, unknown>,
    settingStatus: Record<string, never> | Record<string, unknown>,
  ) {
    return renderToStaticMarkup(
      <SettingsPageRenderer
        page={page}
        settings={settings}
        settingStatus={settingStatus as never}
        onUpdateSetting={noop}
        onBrowsePath={noop}
        onAction={noop}
        onRunDoctorChecks={noop}
      />,
    );
  }

  it("shows the per-row save result", () => {
    const html = render(
      {},
      { a: { state: "saved" }, n: { state: "error", message: "boom" } },
    );
    expect(html).toContain('data-testid="status-a"');
    expect(html).toContain("Saved");
    expect(html).toContain("boom");
  });

  it("shows the endpoint check through the connection state model next to Test", () => {
    const ok = render(
      {
        ollamaEndpoint: "http://h:1",
        _ollamaStatus: { available: true, endpoint: "http://h:1" },
      },
      {},
    );
    expect(ok).toContain("Test again");
    expect(ok).toContain("Connected");
    const bad = render(
      {
        ollamaEndpoint: "http://h:1",
        _ollamaStatus: {
          available: false,
          error: "Not reachable at http://h:1.",
        },
      },
      {},
    );
    expect(bad).toContain("Not reachable at http://h:1.");
    expect(render({}, {})).toContain("Not connected");
  });

  it("offers reset only on rows whose value differs from the default", () => {
    const pageWithDefaults: PageDef = {
      ...page,
      groups: [
        {
          title: "G",
          items: [
            {
              key: "a",
              label: "A toggle",
              description: "",
              type: "toggle",
              default: true,
            },
            {
              key: "n",
              label: "A number",
              description: "",
              type: "number",
              default: 2,
            },
          ],
        },
      ],
    };
    const html = (settings: Record<string, unknown>) =>
      renderToStaticMarkup(
        <SettingsPageRenderer
          page={pageWithDefaults}
          settings={settings}
          onUpdateSetting={noop}
          onBrowsePath={noop}
          onAction={noop}
          onRunDoctorChecks={noop}
        />,
      );
    expect(html({ a: true, n: 2 })).not.toContain("Reset");
    const changed = html({ a: false, n: 2 });
    expect(changed).toContain("Reset A toggle to default");
    expect(changed).not.toContain("Reset A number to default");
  });
});
