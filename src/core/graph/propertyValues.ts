import type {
  GraphPropertyKind,
  GraphPropertyRecord,
  GraphPropertyValue,
} from "../../shared/propertyTypes";

const ISO_DATE_RE =
  /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

/** True for a strict ISO date/datetime string (not just any Date.parse input). */
export function isIsoDateString(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    const d = new Date(Date.UTC(year, month - 1, day));
    return (
      d.getUTCFullYear() === year &&
      d.getUTCMonth() === month - 1 &&
      d.getUTCDate() === day
    );
  }
  return Number.isFinite(Date.parse(value));
}

function toJsonValue(value: unknown): GraphPropertyValue {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString() : null;
  }
  if (typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (Array.isArray(value)) return value.map((item) => toJsonValue(item));
  if (typeof value === "object") {
    const out: Record<string, GraphPropertyValue> = {};
    for (const [key, item] of Object.entries(
      value as Record<string, unknown>,
    )) {
      out[key] = toJsonValue(item);
    }
    return out;
  }
  return String(value);
}

export function classifyPropertyValue(value: unknown): {
  kind: GraphPropertyKind;
  typedValue: GraphPropertyValue;
} {
  if (value === null || value === undefined) {
    return { kind: "null", typedValue: null };
  }
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) {
      return { kind: "unparseable", typedValue: null };
    }
    return { kind: "date", typedValue: value.toISOString() };
  }
  if (typeof value === "string") {
    return isIsoDateString(value)
      ? { kind: "date", typedValue: value }
      : { kind: "string", typedValue: value };
  }
  if (typeof value === "number") {
    return Number.isFinite(value)
      ? { kind: "number", typedValue: value }
      : { kind: "unparseable", typedValue: null };
  }
  if (typeof value === "boolean") {
    return { kind: "boolean", typedValue: value };
  }
  if (Array.isArray(value)) {
    return { kind: "array", typedValue: toJsonValue(value) };
  }
  if (typeof value === "object") {
    return { kind: "object", typedValue: toJsonValue(value) };
  }
  return { kind: "string", typedValue: String(value) };
}

export function makePropertyRecord(
  value: unknown,
  raw: string,
): GraphPropertyRecord {
  const { kind, typedValue } = classifyPropertyValue(value);
  return { raw, kind, value: typedValue };
}
