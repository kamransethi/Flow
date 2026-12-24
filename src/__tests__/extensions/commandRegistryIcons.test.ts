/** @jest-environment jsdom */

import { listEditorCommands } from "../../shared/editorCommandMeta";
import { makeBlockItems } from "../../webview/extensions/CommandRegistry";

describe("slash menu block icons", () => {
  const items = makeBlockItems();
  const byTitle = (title: string) => {
    const item = items.find((i) => i.title === title);
    if (!item) throw new Error(`missing slash item: ${title}`);
    return item;
  };

  it("gives every callout command its own icon", () => {
    const callouts = items.filter((i) => /callout$/.test(i.title));
    expect(callouts).toHaveLength(5);
    expect(new Set(callouts.map((i) => i.icon)).size).toBe(callouts.length);
  });

  it("only the Warning callout uses the warning triangle", () => {
    const warning = byTitle("Warning callout").icon;
    for (const title of [
      "Note callout",
      "Tip callout",
      "Important callout",
      "Caution callout",
    ]) {
      expect(byTitle(title).icon).not.toBe(warning);
    }
  });

  it("HTML comment and Mermaid no longer reuse unrelated icons", () => {
    expect(byTitle("Insert HTML comment").icon).not.toBe(
      byTitle("Code block").icon,
    );
    expect(byTitle("Insert Mermaid diagram").icon).not.toBe(
      byTitle("Insert image").icon,
    );
    expect(byTitle("Insert Mermaid diagram").icon).not.toBe(
      byTitle("Insert file link").icon,
    );
  });

  it("takes every title, description and icon from the command registry", () => {
    const registry = listEditorCommands({ surface: "slash" });
    expect(items.map((i) => i.title)).toEqual(registry.map((m) => m.label));
    expect(items.map((i) => i.icon)).toEqual(registry.map((m) => m.icon));
    expect(items.every((i) => /^[a-z][a-z0-9-]*$/.test(i.icon))).toBe(true);
  });
});
