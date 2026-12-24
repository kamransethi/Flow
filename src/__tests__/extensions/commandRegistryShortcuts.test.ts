/** @jest-environment jsdom */

import type { CommandProviderItem } from "../../webview/extensions/CommandRegistry";

let capturedConfig: {
  items: (arg: { query: string }) => CommandProviderItem[];
} | null = null;

jest.mock("@tiptap/suggestion", () => ({
  Suggestion: jest.fn((config) => {
    capturedConfig = config;
    return {};
  }),
}));

// Load CommandRegistry as if running on the given navigator.platform
async function slashShortcuts(
  platform: string,
): Promise<Record<string, string | undefined>> {
  Object.defineProperty(window.navigator, "platform", {
    value: platform,
    configurable: true,
  });
  capturedConfig = null;
  jest.resetModules();

  const { CommandRegistry } =
    await import("../../webview/extensions/CommandRegistry");
  CommandRegistry.config.addProseMirrorPlugins!.call({ editor: {} } as never);

  const items = capturedConfig!.items({ query: "" });
  const out: Record<string, string | undefined> = {};
  for (const item of items) {
    if (!item.isGroupHeader) {
      out[item.title] = item.shortcut;
    }
  }
  return out;
}

describe("slash menu shortcut labels", () => {
  it("uses Ctrl/Alt/Shift words on Windows", async () => {
    const s = await slashShortcuts("Win32");

    expect(s["Heading 1"]).toBe("Ctrl+Alt+1");
    expect(s["Bullet list"]).toBe("Ctrl+Shift+8");
    expect(s["Code block"]).toBe("Ctrl+Alt+C");
    for (const label of Object.values(s)) {
      expect(label ?? "").not.toMatch(/[⌘⌥⇧]/);
    }
  });

  it("keeps the Mac glyphs on macOS", async () => {
    const s = await slashShortcuts("MacIntel");

    expect(s["Heading 1"]).toBe("⌘⌥1");
    expect(s["Bullet list"]).toBe("⌘⇧8");
    expect(s["Code block"]).toBe("⌘⌥C");
  });
});
