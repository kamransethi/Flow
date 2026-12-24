/** @jest-environment node */
/**
 * Command Palette contract for package.json: user-facing commands are
 * contributed with a title, internal/API commands are hidden from the palette,
 * and keybindings do not collide with built-in editor shortcuts.
 */
import * as fs from "fs";
import * as path from "path";
import { PRODUCT } from "../../shared/productIdentity";

interface Command {
  command: string;
  title: string;
  category?: string;
}
interface Keybinding {
  command: string;
  key: string;
  mac?: string;
  when?: string;
}
interface PaletteEntry {
  command: string;
  when: string;
}

const pkg = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, "../../../package.json"), "utf8"),
) as {
  contributes: {
    commands: Command[];
    keybindings: Keybinding[];
    menus: { commandPalette: PaletteEntry[] };
  };
};

const nls = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, "../../../package.nls.json"), "utf8"),
) as Record<string, string>;
const resolve = (value: string | undefined): string | undefined =>
  value?.replace(/^%(.+)%$/, (_m, key: string) => nls[key]);

const { commands, keybindings, menus } = pkg.contributes;

const USER_FACING = [
  "flow.knowledgeGraph.openGraph",
  "flow.showInGraph",
  "flow.openSettingsPanel",
  "flow.toggleTocOutlineView",
  "flow.showDetailedStats",
];

const INTERNAL = ["flow.getSelectedText", "flow.plugins.runFileCommand"];

describe("command contributions", () => {
  it.each(USER_FACING)("contributes %s with a title and category", (id) => {
    const entry = commands.find((c) => c.command === id);
    expect(entry).toBeDefined();
    expect(resolve(entry?.title)?.length).toBeGreaterThan(0);
    expect(resolve(entry?.category)).toBe(PRODUCT.commandCategory);
  });

  it("has no duplicate command ids", () => {
    const ids = commands.map((c) => c.command);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(INTERNAL)("hides %s from the Command Palette", (id) => {
    const entry = menus.commandPalette.find((m) => m.command === id);
    expect(entry?.when).toBe("false");
  });
});

describe("keybindings", () => {
  it("does not bind Save to Git to cmd+g (Find Next)", () => {
    const bindings = keybindings.filter(
      (k) => k.command === "flow.git.saveAndSync",
    );
    expect(bindings.length).toBeGreaterThan(0);
    for (const b of bindings) {
      expect(b.key).not.toBe("cmd+g");
      expect(b.key).not.toBe("ctrl+g");
    }
  });

  it("binds Save to Git on both mac and win/linux, scoped to Markdown", () => {
    const binding = keybindings.find(
      (k) => k.command === "flow.git.saveAndSync",
    );
    expect(binding?.key).toBe("ctrl+alt+g");
    expect(binding?.mac).toBe("cmd+alt+g");
    for (const b of keybindings) {
      if (b.command !== "flow.git.saveAndSync") continue;
      expect(b.when).toContain("resourceExtname == .md");
    }
  });

  it("scopes every keybinding to Markdown or the Flow editor", () => {
    for (const b of keybindings) {
      expect(b.when).toMatch(
        /resourceExtname == \.md|activeCustomEditorId == flow\.editor/,
      );
    }
  });
});
