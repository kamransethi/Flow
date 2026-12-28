/** Spec 231 shared sheet model rules: columns, identity, presets, sort, CSV. */
import { describe, expect, it } from "@jest/globals";
import {
  buildSheetColumns,
  buildSheetSnapshotCsv,
  filterSheetRows,
  normalizeIdentity,
  parseSheetInput,
  presetMatches,
  SHEET_PRESETS,
  sheetCellEditText,
  sheetCellText,
  sortSheetRows,
  validateSheetValue,
} from "../../shared/sheetModel";
import type {
  SheetColumn,
  SheetRow,
  SheetSnapshot,
} from "../../shared/payloads/sheetPayloads";

function row(
  path: string,
  values: SheetRow["values"],
  extra: Partial<SheetRow> = {},
): SheetRow {
  return {
    path,
    title: path.replace(/\.md$/, ""),
    mtimeMs: 1,
    values,
    linkCount: 0,
    ...extra,
  };
}

function columns(rows: SheetRow[]): SheetColumn[] {
  return buildSheetColumns(rows);
}

describe("spec 231 sheet model", () => {
  it("AC-006 discovers default columns followed by sorted discovered properties", () => {
    const cols = columns([
      row("a.md", {
        status: "Blocked",
        priority: 2,
        due: "2026-12-31",
        owner: "[[Alice]]",
        blocked_by: ["[[Note B]]"],
        "decision owner": "[[Carol]]",
        done: true,
        estimate: 3,
        reviewers: ["[[Alice]]"],
      }),
      row("b.md", { status: "Done" }),
    ]);
    expect(cols.map((c) => c.key)).toEqual([
      "title",
      "status",
      "priority",
      "due",
      "owner",
      "blocked_by",
      "links",
      "decision owner",
      "done",
      "estimate",
      "reviewers",
    ]);
    expect(cols[0]).toMatchObject({ editable: false, derived: true });
    expect(cols.find((c) => c.key === "status")).toMatchObject({
      editable: true,
      options: ["Not started", "In progress", "Blocked", "Done"],
    });
    expect(cols.find((c) => c.key === "blocked_by")?.kind).toBe("array");
    expect(cols.find((c) => c.key === "blocked_by")?.editable).toBe(false);
    expect(cols.find((c) => c.key === "done")?.editable).toBe(true);
    expect(cols.find((c) => c.key === "links")).toMatchObject({
      editable: false,
      derived: true,
    });
  });

  it("AC-007 defines exactly the six presets with Team first", () => {
    expect(SHEET_PRESETS.map((p) => p.id)).toEqual([
      "team",
      "mine",
      "needs-my-decision",
      "blocked",
      "due-this-week",
      "unassigned",
    ]);
    expect(SHEET_PRESETS[0].label).toBe("Team");
  });

  it("AC-008 matches exact owner/assignee with wikilink and alias stripped; reviewers never count", () => {
    expect(normalizeIdentity(" [[Alice|Al]] ")).toBe("alice");
    const rows = [
      row("ol.md", { owner: "[[Alice]]" }),
      row("plain.md", { assignee: "Alice" }),
      row("alias.md", { owner: "[[Alice Wonderland|Ali]]" }),
      row("arr.md", { owner: ["[[Bob]]", "[[alice]]"] }),
      row("rev.md", { reviewers: ["[[Alice]]"] }),
      row("other.md", { owner: "[[Bob]]", last_committed_by: "Alice" }),
    ];
    expect(filterSheetRows(rows, "mine", "alice").map((r) => r.path)).toEqual([
      "ol.md",
      "plain.md",
      "arr.md",
    ]);
    expect(filterSheetRows(rows, "mine", null)).toEqual([]);
    expect(filterSheetRows(rows, "needs-my-decision", "alice")).toEqual([]);
    expect(presetMatches("mine", rows[4], "alice")).toBe(false);
    expect(presetMatches("mine", rows[5], "alice")).toBe(false);
  });

  it("AC-008 matches decision owner for Needs my decision and unassigned ignores assignee", () => {
    const rows = [
      row("dec.md", { decision_owner: "[[Alice]]", owner: "[[Bob]]" }),
      row("assigned.md", { assignee: "[[Carol]]" }),
      row("none.md", { status: "Not started" }),
      row("empty.md", { owner: "", assignee: [] }),
    ];
    expect(
      filterSheetRows(rows, "needs-my-decision", "alice").map((r) => r.path),
    ).toEqual(["dec.md"]);
    expect(
      filterSheetRows(rows, "unassigned", "alice").map((r) => r.path),
    ).toEqual(["none.md", "empty.md"]);
  });

  it("AC-007 filters Blocked and Due this week on the right typed values", () => {
    const now = new Date(2026, 11, 27, 12, 0, 0); // Sunday 2026-12-27
    const rows = [
      row("blocked.md", { status: "Blocked", due: "2026-12-21" }),
      row("done.md", { status: "Done", due: "2026-12-27" }),
      row("next.md", { status: "In progress", due: "2026-12-28" }),
      row("old.md", { status: "In progress", due: "2026-12-20" }),
    ];
    expect(
      filterSheetRows(rows, "blocked", null, now).map((r) => r.path),
    ).toEqual(["blocked.md"]);
    expect(
      filterSheetRows(rows, "due-this-week", null, now).map((r) => r.path),
    ).toEqual(["blocked.md", "done.md"]);
  });

  it("AC-003/AC-006 sorts numeric and date columns with typed order and missing last", () => {
    const rows = [
      row("ten.md", { priority: 10, due: "2026-12-31" }),
      row("two.md", { priority: 2, due: "2026-01-01" }),
      row("one.md", { priority: 1 }),
    ];
    const cols = columns(rows);
    expect(
      sortSheetRows(rows, "priority", "asc", cols).map((r) => r.path),
    ).toEqual(["one.md", "two.md", "ten.md"]);
    expect(sortSheetRows(rows, "due", "asc", cols).map((r) => r.path)).toEqual([
      "two.md",
      "ten.md",
      "one.md",
    ]);
    expect(
      sortSheetRows(rows, "priority", "desc", cols).map((r) => r.path),
    ).toEqual(["ten.md", "two.md", "one.md"]);
  });

  it("AC-009/AC-013 formats non-colour cues and validates typed values/options", () => {
    const r = row("none.md", {}, { title: "No owner" });
    const cols = columns([r]);
    const owner = cols.find((c) => c.key === "owner")!;
    expect(sheetCellText(owner, r)).toBe("Unassigned");
    expect(sheetCellEditText(owner, r)).toBe("");
    expect(validateSheetValue("number", undefined, "abc")).toMatchObject({
      ok: false,
    });
    expect(validateSheetValue("number", undefined, 4)).toEqual({
      ok: true,
      value: 4,
    });
    expect(validateSheetValue("date", undefined, "31-12-2026").ok).toBe(false);
    expect(validateSheetValue("date", undefined, "2026-12-31")).toEqual({
      ok: true,
      value: "2026-12-31",
    });
    expect(
      validateSheetValue("string", ["Not started", "Blocked"], "waiting"),
    ).toMatchObject({ ok: false });
    expect(
      validateSheetValue("string", ["Not started", "Blocked"], "blocked"),
    ).toEqual({ ok: true, value: "Blocked" });
    expect(validateSheetValue("derived", undefined, "x").ok).toBe(false);
    expect(parseSheetInput("3", { ...cols[2], kind: "number" })).toBe(3);
    expect(parseSheetInput("maybe", { ...cols[2], kind: "number" })).toBe(
      "maybe",
    );
    expect(parseSheetInput("TRUE", { ...cols[2], kind: "boolean" })).toBe(true);
  });

  it("AC-011 labelled snapshot CSV leaves source notes untouched and labels the copy", () => {
    const rows = [
      row(
        "a.md",
        { status: "Blocked", owner: "", priority: 1 },
        { title: "Alpha" },
      ),
    ];
    const cols = columns(rows);
    const snapshot: SheetSnapshot = {
      columns: cols,
      rows,
      me: "alice",
      generatedAt: "2026-12-27T00:00:00.000Z",
    };
    const { filename, csv } = buildSheetSnapshotCsv(snapshot, rows, cols);
    expect(filename).toBe("flow-sheet-snapshot-2026-12-27.csv");
    const lines = csv.split(/\r?\n/);
    expect(lines[0]).toMatch(/snapshot/i);
    expect(lines[0]).toMatch(/not the source of truth/i);
    expect(lines[1]).toContain("Title,Status,Priority,Due,Owner");
    expect(lines[2]).toContain("Alpha,Blocked,1,,Unassigned");
    expect(rows[0].values.owner).toBe("");
  });

  it("neutralizes spreadsheet formulas in exported snapshot cells", () => {
    const rows = [
      row(
        "a.md",
        { status: "Blocked", owner: "@mal", priority: 1 },
        { title: "=SUM(A1:A2)" },
      ),
    ];
    const cols = columns(rows);
    const snapshot: SheetSnapshot = {
      columns: cols,
      rows,
      me: null,
      generatedAt: "2026-12-27T00:00:00.000Z",
    };
    const { csv } = buildSheetSnapshotCsv(snapshot, rows, cols);
    expect(csv).toContain("'=SUM(A1:A2)");
    expect(csv).toContain("'@mal");
  });

  it("keeps Status as the fixed-option string column even with mixed data", () => {
    const cols = columns([
      row("a.md", { status: 42 }),
      row("b.md", { status: "Blocked" }),
    ]);
    const status = cols.find((c) => c.key === "status");
    expect(status?.kind).toBe("string");
    expect(status?.options).toEqual([
      "Not started",
      "In progress",
      "Blocked",
      "Done",
    ]);
  });
});
