/** @jest-environment node */
/**
 * Spec 138 (AC14, AC15, AC19): table command metadata is the single source of
 * label, icon, shortcut and disabled reason, and any bound shortcut avoids the
 * VS Code defaults checked.
 */
import {
  EDITOR_COMMAND_META,
  getCommandMeta,
  type EditorCommandMeta,
  type EditorShortcut,
} from "../../shared/editorCommandMeta";

const META: readonly EditorCommandMeta[] = EDITOR_COMMAND_META;

const TABLE_IDS = [
  "row.insertAbove",
  "row.insertBelow",
  "row.moveUp",
  "row.moveDown",
  "row.delete",
  "column.insertLeft",
  "column.insertRight",
  "column.moveLeft",
  "column.moveRight",
  "column.delete",
  "table.sortAscending",
  "table.sortDescending",
  "table.exportCsv",
  "table.toPanels",
  "table.toTable",
  "table.delete",
];

describe("table command metadata", () => {
  it.each(TABLE_IDS)(
    "%s has label, icon, group table and a disabled reason",
    (cmd) => {
      const meta = getCommandMeta(cmd);
      expect(meta).toBeDefined();
      expect(meta!.label.length).toBeGreaterThan(0);
      expect(meta!.icon.length).toBeGreaterThan(0);
      expect(meta!.group).toBe("table");
      expect((meta!.disabledReason ?? "").length).toBeGreaterThan(0);
    },
  );

  it("marks the three delete commands as danger and no other table action", () => {
    const danger = TABLE_IDS.filter((c) => getCommandMeta(c)?.danger);
    expect(danger.sort()).toEqual([
      "column.delete",
      "row.delete",
      "table.delete",
    ]);
  });

  it("gives the four insert commands four different icons", () => {
    const icons = [
      "row.insertAbove",
      "row.insertBelow",
      "column.insertLeft",
      "column.insertRight",
    ].map((c) => getCommandMeta(c)?.icon);
    expect(icons.every((i) => typeof i === "string")).toBe(true);
    expect(new Set(icons).size).toBe(4);
  });

  it("places Sort only under table.* ids (one home for Sort in every surface)", () => {
    const sorts = META.filter((m) => /^Sort\b/.test(m.label));
    expect(sorts.map((m) => m.id).sort()).toEqual([
      "table.sortAscending",
      "table.sortDescending",
    ]);
  });

  it("registers Align left, centre, right and Header row", () => {
    const labels = META.map((m) => m.label);
    for (const l of [
      "Align left",
      "Align centre",
      "Align right",
      "Header row",
    ]) {
      expect(labels).toContain(l);
    }
  });
});

describe("table shortcuts avoid VS Code defaults (AC19)", () => {
  /** Defaults checked: insertLineAfter, deleteLines, delete-word-left. */
  const DENY: EditorShortcut[] = [
    { mod: true, key: "Enter" },
    { mod: true, shift: true, key: "Enter" },
    { mod: true, shift: true, key: "K" },
    { mod: true, key: "Backspace" },
  ];
  const same = (a: EditorShortcut, b: EditorShortcut) =>
    !!a.mod === !!b.mod &&
    !!a.shift === !!b.shift &&
    !!a.alt === !!b.alt &&
    a.key.toLowerCase() === b.key.toLowerCase();

  it("binds no table command to a denylisted VS Code default", () => {
    for (const id of TABLE_IDS) {
      const s = getCommandMeta(id)?.shortcut;
      if (!s) continue;
      for (const d of DENY) expect(same(s, d)).toBe(false);
    }
  });

  it("never gives a table command a shortcut another command already uses", () => {
    for (const id of TABLE_IDS) {
      const s = getCommandMeta(id)?.shortcut;
      if (!s) continue;
      const clash = META.filter(
        (m) => m.id !== id && m.shortcut && same(m.shortcut, s),
      );
      expect(clash.map((m) => m.id)).toEqual([]);
    }
  });
});
