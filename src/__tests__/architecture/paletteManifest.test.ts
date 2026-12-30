/** @jest-environment node */
/**
 * Spec 141, AC 1-4 and 14: the Command Palette manifest. One entry per action,
 * honest `when` clauses, a correct outline title, a generated palette that is
 * up to date, and no startup activation.
 */
import { spawnSync } from "child_process";
import * as fs from "fs";
import * as path from "path";

interface Command {
  command: string;
  title: string;
  category?: string;
}
interface PaletteEntry {
  command: string;
  when?: string | boolean;
}

const root = path.resolve(__dirname, "../../..");
const pkg = JSON.parse(
  fs.readFileSync(path.join(root, "package.json"), "utf8"),
) as {
  activationEvents?: string[];
  contributes: {
    commands: Command[];
    menus: { commandPalette: PaletteEntry[] };
    customEditors?: Array<{ viewType: string }>;
  };
};
const nls = JSON.parse(
  fs.readFileSync(path.join(root, "package.nls.json"), "utf8"),
) as Record<string, string>;

function resolveTitle(c: Command): string {
  return c.title.replace(/^%([^%]+)%$/, (_m, k: string) => nls[k] ?? c.title);
}
const palette = pkg.contributes.menus.commandPalette;
const whenOf = (id: string) => palette.find((e) => e.command === id)?.when;

describe("palette: one entry per action (AC 1)", () => {
  it("has no two commands with the same resolved title", () => {
    const byTitle = new Map<string, string[]>();
    for (const c of pkg.contributes.commands) {
      const t = resolveTitle(c);
      byTitle.set(t, [...(byTitle.get(t) ?? []), c.command]);
    }
    const dupes = [...byTitle].filter(([, ids]) => ids.length > 1);
    expect(dupes).toEqual([]);
  });

  it.each(["Save to Git"])('"%s" appears exactly once', (title) => {
    const hits = pkg.contributes.commands.filter(
      (c) => resolveTitle(c) === title,
    );
    expect(hits).toHaveLength(1);
  });
});

describe("palette: when clauses (AC 2)", () => {
  it("has no commandPalette entry whose when is the constant true", () => {
    const constant = palette.filter(
      (e) => e.when === true || String(e.when).trim() === "true",
    );
    expect(constant).toEqual([]);
  });

  it.each([
    "flow.fixBrokenLinks",
    "flow.fixCurrentFileLinks",
    "flow.openInTextEditor",
    "flow.showDetailedStats",
  ])("%s requires an active Flow or markdown editor", (id) => {
    const when = whenOf(id);
    expect(typeof when).toBe("string");
    expect(when as string).toMatch(
      /activeCustomEditorId|editorLangId\s*==\s*markdown|resourceLangId\s*==\s*markdown/,
    );
  });
});

describe("palette: outline toggle title (AC 3)", () => {
  const cmd = pkg.contributes.commands.find(
    (c) => c.command === "flow.toggleTocOutlineView",
  );

  it("names the outline or table of contents", () => {
    expect(cmd).toBeDefined();
    expect(resolveTitle(cmd as Command)).toMatch(/outline|contents|toc/i);
  });

  it("is not called Toggle Properties and keeps its title in package.nls.json", () => {
    expect(resolveTitle(cmd as Command)).not.toMatch(/properties/i);
    expect(cmd?.title).toMatch(/^%[^%]+%$/);
  });
});

describe("palette: generated file is current (AC 4)", () => {
  it("generate-command-palette --check exits 0", () => {
    const r = spawnSync(
      process.execPath,
      [path.join(root, "scripts/generate-command-palette.mjs"), "--check"],
      { cwd: root, encoding: "utf8" },
    );
    expect(r.status).toBe(0);
  });
});

describe("activation events (AC 14)", () => {
  const events = pkg.activationEvents ?? [];

  it("does not load the host bundle in every window", () => {
    expect(events).not.toContain("onStartupFinished");
    expect(events).not.toContain("*");
  });

  it("still activates for a markdown file", () => {
    expect(events).toContain("onLanguage:markdown");
  });

  it("activates only for the narrow feature-tour pending-open marker", () => {
    expect(events).toContain("workspaceContains:.flow-open-readme.json");
    expect(
      events.filter((event) => event.startsWith("workspaceContains:")),
    ).toEqual(["workspaceContains:.flow-open-readme.json"]);
  });

  it("activates for every contributed custom editor view type", () => {
    const viewTypes = (pkg.contributes.customEditors ?? []).map(
      (editor) => editor.viewType,
    );
    expect(viewTypes).toEqual(
      expect.arrayContaining([
        "flow.editor",
        "flow.bpmn",
        "flow.dmn",
        "flow.form",
        "flow.ofk",
        "flow.spreadsheet",
        "flow.pdf",
        "flow.office",
        "flow.htmlOutline",
        "flow.drawing",
        "flow.cliDiagram",
        "flow.openflowCanvas",
      ]),
    );
    for (const viewType of viewTypes) {
      expect(events).toContain(`onCustomEditor:${viewType}`);
    }
  });

  it("has no onCustomEditor activation event for an unregistered view type", () => {
    const viewTypes = new Set(
      (pkg.contributes.customEditors ?? []).map((editor) => editor.viewType),
    );
    const customEvents = events
      .filter((event) => event.startsWith("onCustomEditor:"))
      .map((event) => event.slice("onCustomEditor:".length));
    for (const viewType of customEvents) {
      expect(viewTypes.has(viewType)).toBe(true);
    }
  });
});
