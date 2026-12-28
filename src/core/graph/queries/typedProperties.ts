import type { GraphSnapshot } from "../types";
import type {
  GraphPropertyRecord,
  GraphPropertyValue,
} from "../../../shared/propertyTypes";

const KIND_RANK: Record<GraphPropertyRecord["kind"], number> = {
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

function stableValue(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "number" || typeof value === "boolean")
    return String(value);
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableValue).join(",")}]`;
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(
      ([a], [b]) => a.localeCompare(b),
    );
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableValue(v)}`).join(",")}}`;
  }
  return String(value);
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, i) => deepEqual(item, b[i]))
    );
  }
  if (typeof a === "object" && typeof b === "object" && a && b) {
    const ak = Object.keys(a);
    const bk = Object.keys(b);
    return (
      ak.length === bk.length &&
      ak.every(
        (key) =>
          Object.prototype.hasOwnProperty.call(b, key) &&
          deepEqual(
            (a as Record<string, unknown>)[key],
            (b as Record<string, unknown>)[key],
          ),
      )
    );
  }
  return false;
}

/** Typed property record, falling back to the legacy string map explicitly. */
export function getPropertyRecord(
  doc: {
    properties: Record<string, string>;
    typedProperties?: Record<string, GraphPropertyRecord>;
  },
  key: string,
): GraphPropertyRecord | undefined {
  const typed = doc.typedProperties;
  if (typed) {
    if (Object.prototype.hasOwnProperty.call(typed, key)) return typed[key];
    const lower = key.toLowerCase();
    const found = Object.keys(typed).find((k) => k.toLowerCase() === lower);
    if (found) return typed[found];
  }
  if (Object.prototype.hasOwnProperty.call(doc.properties, key)) {
    const raw = doc.properties[key];
    return { raw, kind: "legacy", value: raw };
  }
  const lower = key.toLowerCase();
  const compatKey = Object.keys(doc.properties).find(
    (k) => k.toLowerCase() === lower,
  );
  if (compatKey !== undefined) {
    const raw = doc.properties[compatKey];
    return { raw, kind: "legacy", value: raw };
  }
  return undefined;
}

export function compareTypedValues(
  a: GraphPropertyValue,
  b: GraphPropertyValue,
  kind: GraphPropertyRecord["kind"],
): number {
  if (kind === "number") return Number(a) - Number(b);
  if (kind === "date") {
    const ta = Date.parse(String(a));
    const tb = Date.parse(String(b));
    if (Number.isFinite(ta) && Number.isFinite(tb)) return ta - tb;
    return String(a).localeCompare(String(b));
  }
  if (kind === "boolean") return Number(a) - Number(b);
  if (kind === "null") return 0;
  return stableValue(a).localeCompare(stableValue(b));
}

/** Deterministic typed order across kinds; `null`/missing last. */
export function comparePropertyRecords(
  a: GraphPropertyRecord | undefined,
  b: GraphPropertyRecord | undefined,
): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  if (a.kind === "null" && b.kind !== "null") return 1;
  if (b.kind === "null" && a.kind !== "null") return -1;
  const rank = KIND_RANK[a.kind] - KIND_RANK[b.kind];
  if (rank !== 0) return rank;
  return compareTypedValues(a.value, b.value, a.kind);
}

/** True when `expected` matches the record by its real type (no substring). */
export function matchesTypedValue(
  record: GraphPropertyRecord | undefined,
  expected: unknown,
): boolean {
  if (!record) return false;
  if (expected === null || expected === undefined) {
    return record.kind === "null";
  }
  switch (record.kind) {
    case "number": {
      if (typeof expected === "number") return record.value === expected;
      if (typeof expected === "string" && expected.trim() !== "") {
        const n = Number(expected);
        return Number.isFinite(n) && record.value === n;
      }
      return false;
    }
    case "boolean": {
      if (typeof expected === "boolean") return record.value === expected;
      if (typeof expected === "string") {
        const lower = expected.trim().toLowerCase();
        if (lower === "true") return record.value === true;
        if (lower === "false") return record.value === false;
      }
      return false;
    }
    case "date": {
      if (typeof expected !== "string") return false;
      const a = Date.parse(String(record.value));
      const b = Date.parse(expected);
      return Number.isFinite(a) && Number.isFinite(b)
        ? a === b
        : record.value === expected;
    }
    case "string":
    case "legacy":
    case "unparseable": {
      if (typeof expected !== "string") return false;
      return String(record.value).toLowerCase() === expected.toLowerCase();
    }
    case "array":
    case "object": {
      if (typeof expected === "string") {
        try {
          return deepEqual(record.value, JSON.parse(expected));
        } catch {
          return false;
        }
      }
      return deepEqual(record.value, expected);
    }
    case "null":
      return false;
  }
}

export function sortDocPathsByProperty(
  graph: GraphSnapshot,
  property: string,
  direction: "asc" | "desc" = "asc",
): string[] {
  const dir = direction === "desc" ? -1 : 1;
  const key = property.trim();
  const paths = Object.keys(graph.documents);
  return paths.sort((a, b) => {
    const docA = graph.documents[a];
    const docB = graph.documents[b];
    const ra = docA ? getPropertyRecord(docA, key) : undefined;
    const rb = docB ? getPropertyRecord(docB, key) : undefined;
    if (!ra && !rb) return a.localeCompare(b);
    if (!ra) return 1;
    if (!rb) return -1;
    // Missing and null values stay last in both directions.
    const nullOrder =
      (ra.kind === "null" ? 1 : 0) - (rb.kind === "null" ? 1 : 0);
    const raw = comparePropertyRecords(ra, rb);
    const cmp =
      ra.kind === "null" || rb.kind === "null" || nullOrder !== 0
        ? raw
        : raw * dir;
    return cmp !== 0 ? cmp : a.localeCompare(b);
  });
}

export function filterDocPathsByProperty(
  graph: GraphSnapshot,
  property: string,
  expected: unknown,
): string[] {
  return Object.keys(graph.documents)
    .filter((path) => {
      const doc = graph.documents[path];
      if (!doc) return false;
      return matchesTypedValue(getPropertyRecord(doc, property), expected);
    })
    .sort();
}

/** Source notes whose frontmatter property produced a link to `target`. */
export function getPropertyKeySources(
  graph: GraphSnapshot,
  propertyKey: string,
  resolvedPath?: string,
): Array<{
  sourcePath: string;
  target: string;
  to: string | null;
  line: number;
}> {
  const key = propertyKey.toLowerCase();
  const out: Array<{
    sourcePath: string;
    target: string;
    to: string | null;
    line: number;
  }> = [];
  for (const [sourcePath, doc] of Object.entries(graph.documents)) {
    for (const link of doc.outgoing) {
      if ((link.propertyKey ?? "").toLowerCase() !== key) continue;
      if (resolvedPath !== undefined && link.to !== resolvedPath) continue;
      out.push({
        sourcePath,
        target: link.target,
        to: link.to,
        line: link.line,
      });
    }
  }
  return out.sort(
    (a, b) => a.sourcePath.localeCompare(b.sourcePath) || a.line - b.line,
  );
}
