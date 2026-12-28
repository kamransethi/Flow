/**
 * Frontmatter property values shared by the graph index and the sheet view.
 * `raw` is the original source text, `value` the typed JSON value.
 */
export type GraphPropertyKind =
  | "string"
  | "number"
  | "boolean"
  | "date"
  | "array"
  | "object"
  | "null"
  | "unparseable"
  | "legacy";

export type GraphPropertyValue =
  | string
  | number
  | boolean
  | null
  | GraphPropertyValue[]
  | { [key: string]: GraphPropertyValue };

export interface GraphPropertyRecord {
  raw: string;
  kind: GraphPropertyKind;
  value: GraphPropertyValue;
}
