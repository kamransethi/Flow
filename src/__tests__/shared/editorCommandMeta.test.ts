/** @jest-environment node */
/**
 * The metadata table is the single source of every command label, icon,
 * shortcut, group and keyword (ADR 0013). These tests keep it consistent
 * enough that every surface can render straight from it.
 */
import * as fs from "fs";
import * as path from "path";
import {
  COMMAND_GROUP_LABELS,
  COMMAND_GROUP_ORDER,
  EDITOR_COMMAND_IDS,
  EDITOR_COMMAND_META,
  formatShortcutForPlatform,
  getCommandMeta,
  listEditorCommands,
  scoreCommandMeta,
  type EditorCommandMeta,
  type EditorCommandSurface,
} from "../../shared/editorCommandMeta";
import { PRODUCT } from "../../shared/productIdentity";
import { isGapIcon } from "../../webview/icons/gapIcons";

const META: readonly EditorCommandMeta[] = EDITOR_COMMAND_META;

const SURFACES: EditorCommandSurface[] = [
  "toolbar",
  "selection",
  "blockMenu",
  "slash",
  "blockHandle",
  "context",
  "palette",
  "more",
];

const CODICON_CSS = fs.readFileSync(
  path.resolve(
    __dirname,
    "../../../node_modules/@vscode/codicons/dist/codicon.css",
  ),
  "utf8",
);

const PROPER_WORDS = new Set([
  "AI",
  "BPMN",
  "Git",
  "Graphviz",
  "HTML",
  "JSON",
  "Markdown",
  "Mermaid",
  "PDF",
  "Python",
  "TypeScript",
  "Word",
]);

// Variants of one action across surfaces (set vs toggle, host picker vs
// workspace search) intentionally show the same glyph.
const SHARED_ICON_FAMILIES: string[][] = [
  [
    "heading.set1",
    "heading.set2",
    "heading.set3",
    "heading.toggle1",
    "heading.toggle2",
    "heading.toggle3",
    "heading.toggle4",
    "heading.toggle5",
  ],
  ["blockquote.set", "blockquote.toggle"],
  ["callout.note", "alert.toggleNote"],
  ["callout.tip", "alert.toggleTip"],
  ["callout.important", "alert.toggleImportant"],
  ["callout.warning", "alert.toggleWarning"],
  ["callout.caution", "alert.toggleCaution"],
  [
    "codeBlock.insertPlain",
    "codeBlock.plaintext",
    "codeBlock.typescript",
    "codeBlock.python",
    "codeBlock.json",
  ],
  ["mermaid.flowchart", "codeBlock.mermaid"],
  ["ofk.architecture", "codeBlock.ofk"],
  ["image.workspaceSearch", "image.hostPicker"],
  ["table.insertDefault", "table.openDialog"],
  // Insert link and copy the file's link share the link glyph.
  ["link.edit", "file.copyLink"],
];

describe("editor command metadata", () => {
  it("has unique ids and derives the id list from the table", () => {
    const ids = META.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...EDITOR_COMMAND_IDS]).toEqual(ids);
  });

  it("gives every command a label, icon, group, keywords and a surface", () => {
    for (const meta of META) {
      expect(meta.label.trim()).not.toBe("");
      expect(meta.icon.trim()).not.toBe("");
      expect(COMMAND_GROUP_ORDER).toContain(meta.group);
      expect(meta.keywords.length).toBeGreaterThan(0);
      expect(meta.surfaces.length).toBeGreaterThan(0);
      for (const surface of meta.surfaces) {
        expect(SURFACES).toContain(surface);
      }
    }
  });

  it("labels every group", () => {
    expect(Object.keys(COMMAND_GROUP_LABELS).sort()).toEqual(
      [...COMMAND_GROUP_ORDER].sort(),
    );
  });

  it("keeps labels unique within each surface", () => {
    for (const surface of SURFACES) {
      const labels = META.filter((m) => m.surfaces.includes(surface)).map(
        (m) => m.label,
      );
      // Spec 139: code block and callout removal share one verb. The caret
      // is in at most one of them, so they are never offered together.
      const SHARED_BY_EXCLUSIVE_CONTEXTS = new Set(["Turn into paragraph"]);
      const duplicates = labels.filter(
        (l, i) =>
          labels.indexOf(l) !== i && !SHARED_BY_EXCLUSIVE_CONTEXTS.has(l),
      );
      expect({ surface, duplicates }).toEqual({ surface, duplicates: [] });
    }
  });

  it("writes labels in sentence case without emoji or trailing punctuation", () => {
    for (const { id, label } of META) {
      expect({ id, ok: /^[A-Z]/.test(label) }).toEqual({ id, ok: true });
      expect({ id, emoji: /\p{Extended_Pictographic}/u.test(label) }).toEqual({
        id,
        emoji: false,
      });
      // "Export as CSV…": the ellipsis marks a file dialog that follows.
      const trailing = id !== "table.exportCsv" && /[.:…]$|\.\.\./.test(label);
      expect({ id, trailing }).toEqual({
        id,
        trailing: false,
      });

      // The product name is a proper noun ("About Flow").
      const titleCased = label
        .replace(PRODUCT.name, "product")
        .split(" ")
        .slice(1)
        .filter((w) => /^[A-Z][a-z]+$/.test(w) && !PROPER_WORDS.has(w));
      expect({ id, titleCased }).toEqual({ id, titleCased: [] });
    }
  });

  it("starts insert-style labels with a verb", () => {
    const insertGroups = new Set([
      "media",
      "diagrams",
      "data",
      "references",
      "advanced",
    ]);
    for (const meta of META) {
      if (insertGroups.has(meta.group)) {
        expect({
          id: meta.id,
          verb: /^(Insert|Create)\b/.test(meta.label),
        }).toEqual({ id: meta.id, verb: true });
      }
    }
  });

  it("uses only codicons or gap icons", () => {
    for (const { id, icon } of META) {
      const known =
        isGapIcon(icon) || CODICON_CSS.includes(`.codicon-${icon}:before`);
      expect({ id, icon, known }).toEqual({ id, icon, known: true });
    }
  });

  it("shares an icon only between variants of the same action", () => {
    const byIcon = new Map<string, string[]>();
    for (const { id, icon } of META) {
      byIcon.set(icon, [...(byIcon.get(icon) ?? []), id]);
    }

    for (const [icon, ids] of byIcon) {
      if (ids.length < 2) continue;
      const allowed = SHARED_ICON_FAMILIES.some((family) =>
        ids.every((id) => family.includes(id)),
      );
      expect({ icon, ids, allowed }).toEqual({ icon, ids, allowed: true });
    }
  });

  it("fixes the icons the review found wrong", () => {
    const icon = (id: string) => getCommandMeta(id)?.icon;
    const callouts = [
      "callout.warning",
      "callout.tip",
      "callout.important",
      "callout.caution",
    ].map(icon);
    expect(new Set(callouts).size).toBe(4);
    expect(icon("htmlComment.insert")).not.toBe(icon("format.code"));
    expect(icon("mermaid.flowchart")).not.toBe("pie-chart");
    expect(icon("export.git")).not.toBe("github");
  });

  it("groups block-menu items as decided", () => {
    const groupOf = (id: string) => getCommandMeta(id)?.group;
    expect(groupOf("heading.set1")).toBe("text");
    expect(groupOf("callout.tip")).toBe("text");
    expect(groupOf("list.task")).toBe("lists");
    expect(groupOf("emoji.insert")).toBe("media");
    expect(groupOf("bpmn.insert")).toBe("diagrams");
    expect(groupOf("dmn.insert")).toBe("diagrams");
    expect(groupOf("form.insert")).toBe("diagrams");
    expect(groupOf("d2.insert")).toBe("diagrams");
    expect(groupOf("dot.insert")).toBe("diagrams");
    expect(groupOf("drawio.insert")).toBe("diagrams");
    expect(groupOf("ofk.canvas")).toBe("diagrams");
    expect(groupOf("panels.openDialog")).toBe("data");
    expect(groupOf("toc.insert")).toBe("references");
    expect(groupOf("htmlComment.insert")).toBe("advanced");
  });

  it("marks only destructive commands as danger", () => {
    expect(META.filter((m) => m.danger).map((m) => m.id)).toEqual([
      "row.delete",
      "column.delete",
      "table.clearCells",
      "table.delete",
      "link.remove",
      "reviewComment.resolve",
      "format.clear",
      "block.delete",
    ]);
  });

  it("offers the block handle exactly the decided actions", () => {
    const ids = listEditorCommands({ surface: "blockHandle" }).map((m) => m.id);
    for (const id of [
      "block.duplicate",
      "block.copyLink",
      "block.properties",
      "block.delete",
      "paragraph.set",
      "heading.toggle1",
    ]) {
      expect(ids).toContain(id);
    }
    expect(ids.indexOf("block.delete")).toBe(ids.length - 1);
  });
});

describe("block.properties", () => {
  it("opens the block properties card from the block handle and context menu with Alt+Enter", () => {
    expect(getCommandMeta("block.properties")).toMatchObject({
      label: "Block properties",
      group: "block",
      icon: "settings",
      shortcut: { alt: true, key: "Enter" },
      surfaces: ["blockHandle", "context"],
    });
  });
});

describe("formatShortcutForPlatform", () => {
  const cmdShiftC = { mod: true, shift: true, key: "c" };

  it("uses symbols without separators on macOS", () => {
    expect(formatShortcutForPlatform(cmdShiftC, "mac")).toBe("⌘⇧C");
    expect(
      formatShortcutForPlatform({ mod: true, alt: true, key: "1" }, "mac"),
    ).toBe("⌘⌥1");
  });

  it("spells modifiers out on Windows and Linux", () => {
    expect(formatShortcutForPlatform(cmdShiftC, "win")).toBe("Ctrl+Shift+C");
    expect(formatShortcutForPlatform(cmdShiftC, "linux")).toBe("Ctrl+Shift+C");
    expect(
      formatShortcutForPlatform(
        { mod: true, shift: true, alt: true, key: "V" },
        "win",
      ),
    ).toBe("Ctrl+Shift+Alt+V");
  });

  it("names special keys per platform and leaves bare keys alone", () => {
    expect(formatShortcutForPlatform({ key: "Enter", mod: true }, "mac")).toBe(
      "⌘↩",
    );
    expect(formatShortcutForPlatform({ key: "Enter", mod: true }, "win")).toBe(
      "Ctrl+Enter",
    );
    expect(formatShortcutForPlatform({ key: "\\", mod: true }, "linux")).toBe(
      "Ctrl+\\",
    );
  });
});

describe("listEditorCommands", () => {
  it("returns group order then registry order without a query", () => {
    const result = listEditorCommands({ surface: "slash" });
    const groupIndex = result.map((m) => COMMAND_GROUP_ORDER.indexOf(m.group));
    expect([...groupIndex].sort((a, b) => a - b)).toEqual(groupIndex);

    const text = result.filter((m) => m.group === "text").map((m) => m.id);
    expect(text.slice(0, 4)).toEqual([
      "paragraph.set",
      "heading.set1",
      "heading.set2",
      "heading.set3",
    ]);
  });

  it("filters by surface and group", () => {
    const lists = listEditorCommands({ surface: "toolbar", group: "lists" });
    expect(lists.map((m) => m.id)).toEqual([
      "list.bullet",
      "list.ordered",
      "list.task",
    ]);
    expect(
      listEditorCommands({ surface: "slash" }).some(
        (m) => m.id === "format.bold",
      ),
    ).toBe(false);
  });

  it("keeps commands that fit the selection context or apply to any", () => {
    const text = listEditorCommands({ surface: "selection", context: "text" });
    expect(text.map((m) => m.id)).toContain("format.bold");

    const image = listEditorCommands({
      surface: "selection",
      context: "image",
    });
    expect(image.map((m) => m.id)).toContain("link.edit");
    expect(image.map((m) => m.id)).not.toContain("format.bold");
  });

  it("matches the label, keywords and description", () => {
    const ids = (query: string) =>
      listEditorCommands({ surface: "blockMenu", query }).map((m) => m.id);

    expect(ids("mermaid")).toContain("mermaid.flowchart");
    expect(ids("flowchart")).toContain("mermaid.flowchart");
    expect(ids("excel")).toContain("spreadsheet.insert");
    expect(ids("live auto-updating")).toContain("toc.insert");
    expect(ids("zzzzzz")).toEqual([]);
  });

  it("surfaces keyword-only and named diagram inserts near the top", () => {
    const ids = (query: string) =>
      listEditorCommands({ surface: "blockMenu", query }).map((m) => m.id);
    const topContains = (query: string, id: string) => {
      const matches = ids(query);
      expect({ query, matches: matches.slice(0, 3) }).toEqual({
        query,
        matches: expect.arrayContaining([id]),
      });
    };

    topContains("canvas", "ofk.canvas");
    topContains("openflowkit", "ofk.canvas");
    topContains("ofk", "ofk.canvas");
    topContains("d2", "d2.insert");
    topContains("dot", "dot.insert");
    topContains("graphviz", "dot.insert");
    topContains("drawio", "drawio.insert");
    topContains("excalidraw", "drawing.insert");
    topContains("mermaid", "mermaid.flowchart");
  });

  it("requires every query word to match", () => {
    const ids = listEditorCommands({ query: "insert spreadsheet" }).map(
      (m) => m.id,
    );
    expect(ids).toEqual(expect.arrayContaining(["spreadsheet.insert"]));
    expect(ids).not.toContain("toc.insert");
  });

  it("ranks label prefixes above keyword and description hits", () => {
    const ids = listEditorCommands({
      surface: "blockMenu",
      query: "table",
    }).map((m) => m.id);

    expect(ids[0]).toBe("table.insertDefault");
    expect(ids.indexOf("toc.insert")).toBeGreaterThan(
      ids.indexOf("table.insertDefault"),
    );
  });

  it("ranks an exact label above partial matches and ties by registry order", () => {
    const ids = listEditorCommands({ surface: "slash", query: "divider" }).map(
      (m) => m.id,
    );
    expect(ids[0]).toBe("horizontalRule.insert");

    const headings = listEditorCommands({
      surface: "slash",
      query: "heading",
    }).map((m) => m.id);
    expect(headings.slice(0, 3)).toEqual([
      "heading.set1",
      "heading.set2",
      "heading.set3",
    ]);
  });

  it("scores every token and fails the whole query on one miss", () => {
    const table = getCommandMeta("table.insertDefault") as EditorCommandMeta;
    expect(scoreCommandMeta(table, "")).toBeGreaterThan(0);
    expect(scoreCommandMeta(table, "insert table")).toBeGreaterThan(
      scoreCommandMeta(table, "table"),
    );
    expect(scoreCommandMeta(table, "table nonsense")).toBe(0);
  });

  it("matches a skipped-letter query as a last resort", () => {
    const ids = listEditorCommands({ query: "tbl" }).map((m) => m.id);
    expect(ids).toContain("table.insertDefault");
  });
});

describe("destructive commands are red (DESIGN.md § Buttons and danger)", () => {
  const DESTRUCTIVE = /\b(delete|remove|clear|discard|revert|reject)\b/i;
  /** Matches by id that are not destructive, with the reason. */
  const NOT_DESTRUCTIVE: Record<string, string> = {
    "alert.remove": "Turn into paragraph keeps the content",
    "codeBlock.remove": "Turn into paragraph keeps the content",
  };

  it("marks every delete, remove, clear, discard or revert command danger", () => {
    const missing = META.filter(
      (m) =>
        (DESTRUCTIVE.test(m.id.replace(/\./g, " ")) ||
          DESTRUCTIVE.test(m.label)) &&
        !m.danger &&
        !(m.id in NOT_DESTRUCTIVE),
    ).map((m) => m.id);
    expect(missing).toEqual([]);
  });

  it("keeps the allowlist honest", () => {
    for (const id of Object.keys(NOT_DESTRUCTIVE)) {
      const meta = getCommandMeta(id) as EditorCommandMeta;
      expect(meta.danger).toBeFalsy();
    }
  });
});

describe("⋯ menu feature tour entry", () => {
  it("places Open feature tour directly above About Flow", () => {
    const ids = META.map((entry) => entry.id);
    expect(ids.indexOf("app.featureTour")).toBe(ids.indexOf("app.about") - 1);
    const meta = getCommandMeta("app.featureTour");
    expect(meta?.label).toBe("Open feature tour");
    expect(meta?.surfaces).toEqual(["more"]);
  });
});
