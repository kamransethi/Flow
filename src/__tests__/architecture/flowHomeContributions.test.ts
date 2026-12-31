/** @jest-environment node */
/**
 * package.json contract for the Flow home (spec 125, WP-A1): the Activity Bar
 * container, its one Home webview view, the walkthrough, the new commands, the view
 * header actions and the Explorer / editor-title "Flow" submenus.
 */
import * as fs from "fs";
import * as path from "path";

interface Command {
  command: string;
  title: string;
  category?: string;
  icon?: string;
}
interface MenuEntry {
  command?: string;
  submenu?: string;
  when?: string;
  group?: string;
}
interface View {
  type?: string;
  id: string;
  name: string;
  when?: string;
  contextualTitle?: string;
}
interface WalkthroughStep {
  id: string;
  title: string;
  description: string;
  media: { markdown?: string; image?: string; altText?: string };
}

const root = path.resolve(__dirname, "../../..");
const pkg = JSON.parse(
  fs.readFileSync(path.join(root, "package.json"), "utf8"),
) as {
  contributes: {
    commands: Command[];
    keybindings: {
      command: string;
      key: string;
      mac?: string;
      when?: string;
    }[];
    viewsContainers: {
      activitybar: { id: string; title: string; icon: string }[];
    };
    views: Record<string, View[]>;
    viewsWelcome?: { view: string; contents: string; when?: string }[];
    submenus: { id: string; label: string; icon?: string }[];
    menus: Record<string, MenuEntry[]>;
    customEditors: {
      viewType: string;
      displayName: string;
      selector: { filenamePattern: string }[];
      priority?: string;
    }[];
    configurationDefaults: {
      "workbench.editorAssociations": Record<string, string>;
    };
    walkthroughs: {
      id: string;
      title: string;
      description: string;
      steps: WalkthroughStep[];
    }[];
  };
};
const nls = JSON.parse(
  fs.readFileSync(path.join(root, "package.nls.json"), "utf8"),
) as Record<string, string>;
const resolve = (value: string | undefined): string | undefined =>
  value?.replace(/^%(.+)%$/, (_m, key: string) => nls[key]);

const c = pkg.contributes;
const commandIds = new Set(c.commands.map((cmd) => cmd.command));
const command = (id: string) => c.commands.find((cmd) => cmd.command === id);

const HOME_VIEW = "flow.view.home";
const REMOVED_VIEW_IDS = [
  "flow.view.graph",
  "flow.view.linkHealth",
  "flow.view.integrations",
  "flow.view.writing",
  "flow.view.plugins",
  "flow.view.getStarted",
];

const NEW_COMMANDS: Array<[string, string]> = [
  ["flow.linkHealth.rescan", "Re-scan links"],
  ["flow.linkHealth.showIssues", "Show link problems"],
  ["flow.linkHealth.fixLink", "Fix link"],
  ["flow.linkHealth.openLink", "Go to link"],
  ["flow.audit.start", "Check this document"],
  ["flow.plugins.refresh", "Refresh plugins"],
  ["flow.startPresentation", "Start presentation"],
  ["flow.openWalkthrough", "Open Get started"],
  ["flow.home.open", "Open home"],
  ["flow.home.showGetStarted", "Show get started"],
  ["flow.home.refresh", "Refresh home"],
];

describe("Flow Activity Bar container", () => {
  it("declares the flow container with a title and the monochrome icon", () => {
    const container = c.viewsContainers.activitybar.find(
      (v) => v.id === "flow",
    );
    expect(container).toBeDefined();
    expect(resolve(container?.title)).toBe("Flow");
    expect(container?.icon).toBe("media/flow-activity.svg");
    const svg = fs.readFileSync(path.join(root, container!.icon), "utf8");
    expect(svg).toContain('stroke="currentColor"');
    expect(svg).toContain('viewBox="0 0 24 24"');
    expect(svg).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
  });

  it("lists exactly one view, the Home webview, always available", () => {
    const views = c.views.flow;
    expect(views).toHaveLength(1);
    expect(views[0].id).toBe(HOME_VIEW);
    expect(views[0].type).toBe("webview");
    expect(resolve(views[0].name)).toBe("Home");
    expect(views[0].when).toBeUndefined();
    expect(resolve(views[0].contextualTitle)).toBe("Flow");
  });

  it("contributes none of the six removed view ids anywhere", () => {
    const text = fs.readFileSync(path.join(root, "package.json"), "utf8");
    for (const id of REMOVED_VIEW_IDS) expect(text).not.toContain(id);
  });

  it("has no viewsWelcome entries (Home renders its own empty states)", () => {
    expect(c.viewsWelcome ?? []).toEqual([]);
  });
});

describe("spec 125 commands", () => {
  it.each(NEW_COMMANDS)(
    "contributes %s titled %p under the Flow category",
    (id, title) => {
      const entry = command(id);
      expect(entry).toBeDefined();
      expect(resolve(entry?.title)).toBe(title);
      expect(resolve(entry?.category)).toBe("Flow");
    },
  );

  it("retitles the link repair commands", () => {
    expect(resolve(command("flow.fixCurrentFileLinks")?.title)).toBe(
      "Repair links in current file",
    );
    expect(resolve(command("flow.fixBrokenLinks")?.title)).toBe(
      "Show all broken links",
    );
  });

  it("puts every command under the Flow category", () => {
    const missing = c.commands
      .filter((cmd) => resolve(cmd.category) !== "Flow")
      .map((cmd) => cmd.command);
    expect(missing).toEqual([]);
  });

  it("uses sentence-case titles without a second prefix", () => {
    for (const cmd of c.commands) {
      const title = resolve(cmd.title) ?? "";
      expect(title).not.toMatch(/:/);
      expect(title).not.toMatch(/\.\.\.$/);
      // Second word onwards is lower case unless it is a proper name.
      const words = title.split(" ").slice(1);
      for (const w of words) {
        if (/^[A-Z][a-z]+$/.test(w)) {
          expect([
            "Flow",
            "Sheets",
            "Git",
            "Markdown",
            "Copilot",
            "Chat",
            "MCP",
            "Properties",
            "Get",
            "Word",
            "PDF",
            "AI",
            "HTML",
            "Mermaid",
            "BPMN",
            "Graphviz",
            "Windows",
          ]).toContain(w);
        }
      }
    }
  });

  it.each([
    "flow.linkHealth.fixLink",
    "flow.linkHealth.openLink",
    "flow.getSelectedText",
    "flow.plugins.runFileCommand",
    "flow.update.install",
    "flow.home.open",
  ])("hides %s from the Command Palette", (id) => {
    const entry = c.menus.commandPalette.find((m) => m.command === id);
    expect(entry?.when).toBe("false");
  });

  it("leaves panel commands ungated and gates the skills marketplace palette entries", () => {
    const palette = c.menus.commandPalette;
    for (const id of ["flow.home.showGetStarted", "flow.home.refresh"]) {
      const entry = palette.find((m) => m.command === id);
      expect(entry).toBeDefined();
      expect(entry?.when).toBeUndefined();
    }
    for (const id of [
      "flow.skills.openLibrary",
      "flow.skills.updateAll",
      "flow.skills.addSource",
    ]) {
      const entry = palette.find((m) => m.command === id);
      expect(entry?.when).toBe("config.flow.skills.marketplace.enabled");
    }
  });

  it("keeps flow.home.enabled only as a deprecated, ignored setting", () => {
    const props = (
      pkg.contributes as unknown as {
        configuration: {
          properties: Record<
            string,
            { markdownDescription?: string; deprecationMessage?: string }
          >;
        };
      }
    ).configuration.properties;
    const prop = props["flow.home.enabled"];
    const desc = prop.markdownDescription ?? "";
    expect(desc).toContain("Deprecated");
    expect(desc).toContain("ignored");
    expect(desc).not.toContain("Beta");
    expect(prop.deprecationMessage ?? "").toContain("Deprecated");
  });

  it("gates the manual update check behind the auto-update feature flag", () => {
    const entry = c.menus.commandPalette.find(
      (m) => m.command === "flow.update.check",
    );
    expect(entry?.when).toBe("config.flow.autoUpdate.enabled");
  });

  it("binds Start presentation in the Flow editor", () => {
    const binding = c.keybindings.find(
      (k) => k.command === "flow.startPresentation",
    );
    expect(binding?.key).toBe("ctrl+shift+alt+p");
    expect(binding?.mac).toBe("cmd+shift+alt+p");
    expect(binding?.when).toBe("activeCustomEditorId == flow.editor");
  });
});

describe("view menus", () => {
  it("gives Home a refresh and settings header action with icons, and Get started in the overflow", () => {
    const entries = c.menus["view/title"];
    for (const entry of entries)
      expect(entry.when).toBe(`view == ${HOME_VIEW}`);
    const nav = entries.filter((m) => m.group?.startsWith("navigation"));
    expect(nav.map((m) => m.command)).toEqual([
      "flow.home.refresh",
      "flow.openSettingsPanel",
    ]);
    for (const entry of nav) {
      expect(command(entry.command!)?.icon).toMatch(/^\$\([a-z-]+\)$/);
    }
    expect(
      entries.find((m) => m.command === "flow.home.showGetStarted")?.group,
    ).not.toMatch(/^navigation/);
  });

  it("references only contributed commands in every view menu", () => {
    for (const entry of c.menus["view/title"]) {
      expect(commandIds.has(entry.command!)).toBe(true);
    }
  });

  it("has no per-item view context menu", () => {
    expect(c.menus["view/item/context"]).toBeUndefined();
  });
});

describe("Explorer and editor-title Flow submenus", () => {
  const FLOW_EXPLORER_ITEMS = [
    "flow.openFile",
    "flow.openInTextEditor",
    "flow.fixBrokenLinks",
    "flow.fixCurrentFileLinks",
    "flow.openWithSystem",
    "flow.markitdown.convertToMarkdown",
    "flow.markitdown.openAsMarkdown",
    "flow.plugins.runFileCommand",
    "flow.unwrapParagraphs",
    "flow.openHtmlOutline",
  ];

  it("declares the Flow submenus", () => {
    const explorer = c.submenus.find((s) => s.id === "flow.explorer.flow");
    expect(resolve(explorer?.label)).toBe("Flow");
    const editorTitle = c.submenus.find(
      (s) => s.id === "flow.editorTitle.flow",
    );
    expect(resolve(editorTitle?.label)).toBe("Flow");
  });

  it("leaves only the Flow submenu in the Explorer context menu", () => {
    const top = c.menus["explorer/context"];
    expect(top).toHaveLength(1);
    expect(top[0].submenu).toBe("flow.explorer.flow");
  });

  it("moves all ten Flow items into the submenu, grouped, keeping their when clauses", () => {
    const items = c.menus["flow.explorer.flow"];
    expect(items.map((m) => m.command).sort()).toEqual(
      [...FLOW_EXPLORER_ITEMS].sort(),
    );
    for (const item of items) {
      expect(item.when).toBeTruthy();
      expect(item.group).toMatch(/^\d_[a-z]+@\d+$/);
    }
    const groups = new Set(items.map((m) => m.group!.split("@")[0]));
    expect(groups.size).toBeGreaterThanOrEqual(3);
    const when = (id: string) => items.find((m) => m.command === id)?.when;
    expect(when("flow.fixBrokenLinks")).toBe(
      "resourceExtname == .md || explorerResourceIsFolder",
    );
    expect(when("flow.plugins.runFileCommand")).toBe(
      "resourceExtname in flow.plugins.contextMenuExtensions",
    );
  });

  it("shows Graph and Present icons in the Flow editor title (P-32)", () => {
    const inline = c.menus["editor/title"].filter(
      (m) =>
        m.group?.startsWith("navigation") &&
        m.when === "activeCustomEditorId == flow.editor",
    );
    expect(inline.map((m) => m.command)).toEqual([
      "flow.showInGraph",
      "flow.startPresentation",
    ]);
    expect(command("flow.showInGraph")?.icon).toBeTruthy();
    expect(command("flow.startPresentation")?.icon).toBe("$(play)");
  });

  it("adds the editor-title Flow submenu with existing commands only", () => {
    const entry = c.menus["editor/title"].find(
      (m) => m.submenu === "flow.editorTitle.flow",
    );
    expect(entry).toBeDefined();
    const items = c.menus["flow.editorTitle.flow"];
    expect(items.length).toBeGreaterThan(3);
    for (const item of items) expect(commandIds.has(item.command!)).toBe(true);
  });
});

describe("Drawing custom editor", () => {
  it("registers flow.drawing for *.excalidraw", () => {
    const editor = c.customEditors.find((e) => e.viewType === "flow.drawing");
    expect(resolve(editor?.displayName)).toBe("Drawing");
    expect(editor?.selector).toEqual([{ filenamePattern: "*.excalidraw" }]);
    expect(editor?.priority).toBe("default");
  });
});

describe("Flow Outline custom editor", () => {
  it("opens *.html and *.htm by default, but not in Git diffs", () => {
    const editor = c.customEditors.find(
      (e) => e.viewType === "flow.htmlOutline",
    );
    expect(resolve(editor?.displayName)).toBe("Flow Outline");
    expect(editor?.selector).toEqual([
      { filenamePattern: "*.html" },
      { filenamePattern: "*.htm" },
    ]);
    expect(editor?.priority).toBe("default");
    expect(
      c.configurationDefaults["workbench.editorAssociations"][
        "{git,gitlens,git-show}:/**/*.{html,htm}"
      ],
    ).toBe("default");
  });

  it("keeps Markdown comparisons out of Flow, including Speedy Git's git-show scheme", () => {
    expect(
      c.configurationDefaults["workbench.editorAssociations"][
        "{git,gitlens,git-show}:/**/*.{md,markdown}"
      ],
    ).toBe("default");
  });
});

describe("Get started walkthrough", () => {
  const walkthrough = c.walkthroughs.find((w) => w.id === "flow.getStarted");

  it("has four to six steps with titles and descriptions", () => {
    expect(walkthrough).toBeDefined();
    expect(resolve(walkthrough?.title)).toBeTruthy();
    const steps = walkthrough!.steps;
    expect(steps.length).toBeGreaterThanOrEqual(4);
    expect(steps.length).toBeLessThanOrEqual(6);
    for (const step of steps) {
      expect(resolve(step.title)).toBeTruthy();
      expect(resolve(step.description)).toBeTruthy();
    }
  });

  it("points every step at a Markdown file in media/walkthrough/", () => {
    for (const step of walkthrough!.steps) {
      expect(step.media.markdown).toMatch(/^media\/walkthrough\/[\w-]+\.md$/);
      expect(fs.existsSync(path.join(root, step.media.markdown!))).toBe(true);
    }
  });

  it("only uses command links that are contributed or built in", () => {
    for (const step of walkthrough!.steps) {
      const text = resolve(step.description) ?? "";
      for (const m of text.matchAll(/\(command:([\w.]+)/g)) {
        if (m[1].startsWith("flow.")) {
          expect(commandIds.has(m[1])).toBe(true);
        }
      }
    }
  });

  it("ships the walkthrough Markdown in the .vsix", () => {
    const ignore = fs.readFileSync(path.join(root, ".vscodeignore"), "utf8");
    expect(ignore.split("\n")).toContain("!media/walkthrough/*.md");
  });
});
