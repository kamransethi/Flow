/**
 * Pure sheet-first model rules shared by the host handler and the webview:
 * column discovery, identity/preset matching, typed sort, validation and the
 * labelled snapshot CSV. No DOM, filesystem or VS Code access.
 */
import type { GraphPropertyKind, GraphPropertyValue } from "./propertyTypes";
import type {
  SheetColumn,
  SheetPresetId,
  SheetRow,
  SheetSnapshot,
} from "./payloads/sheetPayloads";

export const SHEET_STATUS_OPTIONS = [
  "Not started",
  "In progress",
  "Blocked",
  "Done",
] as const;

export const SHEET_PRESETS: ReadonlyArray<{
  id: SheetPresetId;
  label: string;
}> = [
  { id: "team", label: "Team" },
  { id: "mine", label: "Mine" },
  { id: "needs-my-decision", label: "Needs my decision" },
  { id: "blocked", label: "Blocked" },
  { id: "due-this-week", label: "Due this week" },
  { id: "unassigned", label: "Unassigned" },
];

export const SHEET_SORT_OPTIONS: ReadonlyArray<{
  key: string;
  label: string;
}> = [
  { key: "title", label: "Title" },
  { key: "priority", label: "Priority" },
  { key: "due", label: "Due" },
  { key: "status", label: "Status" },
  { key: "owner", label: "Owner" },
];

export const SHEET_DEFAULT_COLUMN_KEYS = [
  "title",
  "status",
  "priority",
  "due",
  "owner",
  "blocked_by",
  "links",
] as const;

const ISO_DATE_RE =
  /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

const TYPE_RANK: Record<GraphPropertyKind, number> = {
  number: 0,
  date: 1,
  boolean: 2,
  string: 3,
  array: 4,
  object: 5,
  unparseable: 6,
  legacy: 7,
  null: 8,
};

export function isIsoDateString(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly) {
    const d = new Date(
      Date.UTC(
        Number(dateOnly[1]),
        Number(dateOnly[2]) - 1,
        Number(dateOnly[3]),
      ),
    );
    return (
      d.getUTCFullYear() === Number(dateOnly[1]) &&
      d.getUTCMonth() === Number(dateOnly[2]) - 1 &&
      d.getUTCDate() === Number(dateOnly[3])
    );
  }
  return Number.isFinite(Date.parse(value));
}

export function kindOfValue(
  value: GraphPropertyValue | undefined,
): GraphPropertyKind {
  if (value === null || value === undefined) return "null";
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  if (typeof value === "string")
    return isIsoDateString(value) ? "date" : "string";
  if (Array.isArray(value)) return "array";
  return "object";
}

export function isScalarKind(kind: SheetColumn["kind"]): boolean {
  return (
    kind === "string" ||
    kind === "number" ||
    kind === "boolean" ||
    kind === "date"
  );
}

function valueLookup(
  row: SheetRow,
  key: string,
): GraphPropertyValue | undefined {
  if (Object.prototype.hasOwnProperty.call(row.values, key))
    return row.values[key];
  const wanted = key.toLowerCase();
  const found = Object.keys(row.values).find((k) => k.toLowerCase() === wanted);
  return found === undefined ? undefined : row.values[found];
}

function columnWidth(label: string, kind: SheetColumn["kind"]): number {
  if (label === "Title" || label === "title") return 240;
  if (label === "Status" || label === "status") return 120;
  if (label === "Priority" || label === "priority") return 96;
  if (label === "Due" || label === "due") return 118;
  if (label === "Owner" || label === "owner") return 140;
  if (label === "Blocked by" || label === "blocked_by") return 170;
  if (label === "Links" || label === "links") return 72;
  if (kind === "number") return 90;
  if (kind === "boolean") return 84;
  if (kind === "date") return 118;
  if (kind === "array" || kind === "object") return 170;
  return 160;
}

function titleLabel(key: string): string {
  const words = key.replace(/[_-]+/g, " ").trim();
  if (!words) return key;
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Build default + discovered columns from the snapshot rows. */
export function buildSheetColumns(rows: readonly SheetRow[]): SheetColumn[] {
  const kindFor = (key: string): GraphPropertyKind | null => {
    for (const row of rows) {
      const v = valueLookup(row, key);
      if (v !== undefined && v !== null) return kindOfValue(v);
    }
    return null;
  };
  const defaults: Array<{
    key: string;
    label: string;
    kind: GraphColumnKind;
    derived: boolean;
    fallbackKind: GraphPropertyKind;
    options?: string[];
  }> = [
    {
      key: "title",
      label: "Title",
      kind: "derived",
      derived: true,
      fallbackKind: "string",
    },
    {
      key: "status",
      label: "Status",
      kind: "string",
      derived: false,
      fallbackKind: "string",
      options: [...SHEET_STATUS_OPTIONS],
    },
    {
      key: "priority",
      label: "Priority",
      kind: "number",
      derived: false,
      fallbackKind: "number",
    },
    {
      key: "due",
      label: "Due",
      kind: "date",
      derived: false,
      fallbackKind: "date",
    },
    {
      key: "owner",
      label: "Owner",
      kind: "string",
      derived: false,
      fallbackKind: "string",
    },
    {
      key: "blocked_by",
      label: "Blocked by",
      kind: "string",
      derived: false,
      fallbackKind: "string",
    },
    {
      key: "links",
      label: "Links",
      kind: "derived",
      derived: true,
      fallbackKind: "number",
    },
  ];
  const columns: SheetColumn[] = defaults.map((def) => {
    if (def.kind === "derived") {
      return {
        key: def.key,
        label: def.label,
        kind: "derived",
        editable: false,
        derived: true,
        width: columnWidth(def.label, "derived"),
      };
    }
    const inferred = def.key === "blocked_by" ? kindFor(def.key) : null;
    const kind = inferred && inferred !== "null" ? inferred : def.fallbackKind;
    return {
      key: def.key,
      label: def.label,
      kind,
      editable: isScalarKind(kind),
      derived: false,
      ...(def.options ? { options: def.options } : {}),
      width: columnWidth(def.label, kind),
    };
  });

  const seen = new Set<string>(SHEET_DEFAULT_COLUMN_KEYS);
  const discoveredKeys = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row.values)) {
      const lower = key.toLowerCase();
      if (seen.has(lower) || lower.startsWith("_")) continue;
      discoveredKeys.add(lower);
    }
  }
  for (const key of [...discoveredKeys].sort((a, b) => a.localeCompare(b))) {
    const kind = kindFor(key) ?? "string";
    const label = titleLabel(key);
    columns.push({
      key,
      label,
      kind,
      editable: isScalarKind(kind),
      derived: false,
      width: columnWidth(label, kind === "null" ? "string" : kind),
    });
  }
  return columns;
}

type GraphColumnKind = GraphPropertyKind | "derived";

/** Strip wikilink brackets / alias and lowercase for exact identity matching. */
export function normalizeIdentity(raw: string): string {
  let value = raw.trim();
  if (value.startsWith("[[") && value.endsWith("]]"))
    value = value.slice(2, -2);
  const pipe = value.indexOf("|");
  if (pipe >= 0) value = value.slice(0, pipe);
  return value.trim().toLowerCase();
}

export function normalizePersonValues(
  value: GraphPropertyValue | undefined,
): string[] {
  if (value === null || value === undefined) return [];
  if (typeof value === "string") {
    const n = normalizeIdentity(value);
    return n ? [n] : [];
  }
  if (Array.isArray(value)) {
    return value.flatMap((entry) =>
      typeof entry === "string" ? normalizePersonValues(entry) : [],
    );
  }
  return [];
}

export function matchesIdentity(
  value: GraphPropertyValue | undefined,
  me: string | null,
): boolean {
  if (!me) return false;
  const wanted = normalizeIdentity(me);
  if (!wanted) return false;
  return normalizePersonValues(value).includes(wanted);
}

export function isRowUnassigned(row: SheetRow): boolean {
  return (
    normalizePersonValues(valueLookup(row, "owner")).length === 0 &&
    normalizePersonValues(valueLookup(row, "assignee")).length === 0
  );
}

function statusIsBlocked(row: SheetRow): boolean {
  const status = valueLookup(row, "status");
  if (typeof status === "string")
    return status.trim().toLowerCase() === "blocked";
  if (Array.isArray(status)) {
    return status.some(
      (v) => typeof v === "string" && v.trim().toLowerCase() === "blocked",
    );
  }
  return false;
}

function parseDateValue(value: GraphPropertyValue | undefined): Date | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    return new Date(
      Number(dateOnly[1]),
      Number(dateOnly[2]) - 1,
      Number(dateOnly[3]),
    );
  }
  const parsed = new Date(trimmed);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function weekRange(now: Date): { start: Date; end: Date } {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = start.getDay(); // 0 Sunday .. 6 Saturday
  const offsetToMonday = (day + 6) % 7;
  start.setDate(start.getDate() - offsetToMonday);
  const end = new Date(start);
  end.setDate(start.getDate() + 7);
  return { start, end };
}

function isDueThisWeek(row: SheetRow, now: Date): boolean {
  const due = parseDateValue(valueLookup(row, "due"));
  if (!due) return false;
  const { start, end } = weekRange(now);
  return due.getTime() >= start.getTime() && due.getTime() < end.getTime();
}

export function presetMatches(
  preset: SheetPresetId,
  row: SheetRow,
  me: string | null,
  now: Date = new Date(),
): boolean {
  switch (preset) {
    case "team":
      return true;
    case "mine":
      return (
        matchesIdentity(valueLookup(row, "owner"), me) ||
        matchesIdentity(valueLookup(row, "assignee"), me)
      );
    case "needs-my-decision":
      return matchesIdentity(valueLookup(row, "decision_owner"), me);
    case "blocked":
      return statusIsBlocked(row);
    case "due-this-week":
      return isDueThisWeek(row, now);
    case "unassigned":
      return isRowUnassigned(row);
  }
}

export function filterSheetRows(
  rows: readonly SheetRow[],
  preset: SheetPresetId,
  me: string | null,
  now: Date = new Date(),
): SheetRow[] {
  return rows.filter((row) => presetMatches(preset, row, me, now));
}

function stableValue(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableValue).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(
    ([a], [b]) => a.localeCompare(b),
  );
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableValue(v)}`).join(",")}}`;
}

function compareValues(
  a: GraphPropertyValue,
  b: GraphPropertyValue,
  kind: GraphColumnKind,
): number {
  if (
    (kind === "number" || kind === "derived") &&
    typeof a === "number" &&
    typeof b === "number"
  ) {
    return a - b;
  }
  if (kind === "boolean") return Number(a) - Number(b);
  if (kind === "date") {
    const ta = a instanceof Date ? a.getTime() : Date.parse(String(a));
    const tb = b instanceof Date ? b.getTime() : Date.parse(String(b));
    if (Number.isFinite(ta) && Number.isFinite(tb)) return ta - tb;
  }
  return stableValue(a).localeCompare(stableValue(b));
}

function cellSortValue(
  row: SheetRow,
  key: string,
): { kind: GraphColumnKind; value: GraphPropertyValue } | null {
  if (key === "title") return { kind: "string", value: row.title };
  if (key === "links") return { kind: "derived", value: row.linkCount };
  const value = valueLookup(row, key);
  if (value === undefined || value === null) return null;
  return { kind: kindOfValue(value), value };
}

export function sortSheetRows(
  rows: readonly SheetRow[],
  sortKey: string,
  direction: "asc" | "desc" = "asc",
  columns: readonly SheetColumn[] = [],
): SheetRow[] {
  const dir = direction === "desc" ? -1 : 1;
  const key = sortKey || "title";
  const columnKind = columns.find((c) => c.key === key)?.kind;
  const sorted = [...rows];
  sorted.sort((a, b) => {
    const av = cellSortValue(a, key);
    const bv = cellSortValue(b, key);
    if (!av && !bv) return a.path.localeCompare(b.path);
    if (!av) return 1;
    if (!bv) return -1;
    const kind = columnKind ?? av.kind;
    const cmp = compareValues(av.value, bv.value, kind);
    return cmp !== 0 ? cmp * dir : a.path.localeCompare(b.path);
  });
  return sorted;
}

export function formatSheetValue(
  value: GraphPropertyValue | undefined,
): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) {
    return value
      .map((entry) =>
        typeof entry === "string" ||
        typeof entry === "number" ||
        typeof entry === "boolean"
          ? String(entry)
          : formatSheetValue(entry),
      )
      .filter((text) => text !== "")
      .join(", ");
  }
  return Object.entries(value)
    .map(([k, v]) => `${k}: ${formatSheetValue(v)}`)
    .join(", ");
}

/** Display text for a sheet cell, including non-colour cues. */
export function sheetCellText(column: SheetColumn, row: SheetRow): string {
  if (column.key === "title") return row.title;
  if (column.key === "links") return String(row.linkCount);
  if (column.key === "owner") {
    if (isRowUnassigned(row)) return "Unassigned";
    return formatSheetValue(valueLookup(row, column.key));
  }
  return formatSheetValue(valueLookup(row, column.key));
}

/** Raw editable text shown in the overlay editor for a cell. */
export function sheetCellEditText(column: SheetColumn, row: SheetRow): string {
  const value = valueLookup(row, column.key);
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "string" || typeof value === "number")
    return String(value);
  return formatSheetValue(value);
}

export function parseSheetInput(
  input: string,
  column: SheetColumn,
): GraphPropertyValue {
  if (column.kind === "number") {
    const text = input.trim();
    if (text !== "") {
      const n = Number(text);
      if (Number.isFinite(n)) return n;
    }
    return input;
  }
  if (column.kind === "boolean") {
    const text = input.trim().toLowerCase();
    if (text === "true") return true;
    if (text === "false") return false;
    return input;
  }
  return input;
}

export type SheetValueValidation =
  { ok: true; value: GraphPropertyValue } | { ok: false; reason: string };

export function validateSheetValue(
  kind: GraphColumnKind,
  options: readonly string[] | undefined,
  value: GraphPropertyValue,
): SheetValueValidation {
  if (kind === "derived" || !isScalarKind(kind)) {
    return { ok: false, reason: "This column is read-only." };
  }
  if (kind === "number") {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return { ok: false, reason: "Enter a number, for example 3." };
    }
    return { ok: true, value };
  }
  if (kind === "boolean") {
    if (typeof value !== "boolean") {
      return { ok: false, reason: "Enter true or false." };
    }
    return { ok: true, value };
  }
  if (kind === "date") {
    if (typeof value !== "string" || !isIsoDateString(value.trim())) {
      return {
        ok: false,
        reason: "Enter a date as YYYY-MM-DD, for example 2026-12-31.",
      };
    }
    return { ok: true, value: value.trim() };
  }
  if (typeof value !== "string") {
    return { ok: false, reason: "Enter text." };
  }
  if (options && options.length > 0) {
    const trimmed = value.trim();
    const match = options.find(
      (option) => option.toLowerCase() === trimmed.toLowerCase(),
    );
    if (!match) {
      return {
        ok: false,
        reason: `Choose one of: ${options.join(", ")}.`,
      };
    }
    return { ok: true, value: match };
  }
  return { ok: true, value };
}

function csvEscape(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function safeCsvCell(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/** Labelled snapshot CSV: first line states it is not the source of truth. */
export function buildSheetSnapshotCsv(
  snapshot: SheetSnapshot,
  rows: readonly SheetRow[],
  columns: readonly SheetColumn[],
): { filename: string; csv: string } {
  const stamp = snapshot.generatedAt.slice(0, 10) || "sheet";
  const lines = [
    "# Flow sheet snapshot - not the source of truth. Edit the notes to change data.",
    columns.map((c) => csvEscape(c.label)).join(","),
  ];
  for (const row of rows) {
    lines.push(
      columns
        .map((column) => csvEscape(safeCsvCell(sheetCellText(column, row))))
        .join(","),
    );
  }
  return {
    filename: `flow-sheet-snapshot-${stamp}.csv`,
    csv: `${lines.join("\r\n")}\r\n`,
  };
}

/** ISO date string for an IronCalc serial (Excel 1900 date system). */
export function dateToExcelSerial(isoDate: string): number {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!dateOnly) return NaN;
  const utc = Date.UTC(
    Number(dateOnly[1]),
    Number(dateOnly[2]) - 1,
    Number(dateOnly[3]),
  );
  return Math.round((utc - Date.UTC(1899, 11, 30)) / 86_400_000);
}

export function columnIndexByKey(
  columns: readonly SheetColumn[],
  key: string,
): number {
  return columns.findIndex((c) => c.key === key);
}

export { TYPE_RANK, valueLookup };
