/**
 * Canonical tool registry (spec 247): public module for every capability's
 * canonical stem, description, schema, hints, CLI mapping, waiver and example.
 * Data lives in two internal modules only to keep each file under 800 lines.
 */
import { CORE_CAPABILITIES } from "./toolRegistryCoreCapabilities";
import { EXTRA_CAPABILITIES } from "./toolRegistryExtrasCapabilities";
import {
  ADDITIVE_WRITE_ANNOTATIONS,
  CREATE_ANNOTATIONS,
  DESTRUCTIVE_WRITE_ANNOTATIONS,
  READ_ONLY_ANNOTATIONS,
  SESSION_ATTACH_ANNOTATIONS,
  type ToolAnnotations,
} from "./toolHints";
import type {
  Capability,
  ToolProperty,
  ToolSurface,
} from "./toolRegistryModel";

export * from "./toolRegistryModel";
export type { ToolAnnotations };

export const CAPABILITIES = [
  ...CORE_CAPABILITIES,
  ...EXTRA_CAPABILITIES,
] as const satisfies readonly Capability[];

export type ToolCapability = Capability;
export type CapabilityStem = (typeof CAPABILITIES)[number]["stem"];
export type CliStem = Extract<
  (typeof CAPABILITIES)[number],
  { cli: true }
>["stem"];
export type McpStem = Extract<
  (typeof CAPABILITIES)[number],
  { mcp: true }
>["stem"];
export type LmStem = Extract<
  (typeof CAPABILITIES)[number],
  { lm: true }
>["stem"];
export type McpToolName = `flow_${McpStem}`;
export type LmToolName = `flow_${LmStem}`;

export const CAPABILITY_BY_STEM = new Map<string, Capability>(
  CAPABILITIES.map((c) => [c.stem, c]),
);

export function kebab(stem: string): string {
  return stem.replace(/_/g, "-");
}

export function cliCommandOf(cap: Capability): string {
  return cap.cliCommand ?? kebab(cap.stem);
}

export function toolNameOf(stem: string): string {
  return `flow_${stem}`;
}

export function referenceNameOf(stem: string): string {
  return `flow-${kebab(stem)}`;
}

export function cliCapabilities(): Capability[] {
  return CAPABILITIES.filter((c) => c.cli);
}

export function mcpCapabilities(): Capability[] {
  return CAPABILITIES.filter((c) => c.mcp);
}

export function lmCapabilities(): Capability[] {
  return CAPABILITIES.filter((c) => c.lm);
}

export function cliFlagName(cap: Capability, key: string): string {
  return cap.cliFlags?.[key] ?? kebab(key);
}

/** JSON Schema object for MCP tools/list and LM inputSchema. */
export function inputSchemaOf(cap: Capability): {
  type: "object";
  properties: Record<string, ToolProperty>;
  required?: string[];
} {
  const { properties, required } = cap.inputSchema;
  return {
    type: "object",
    properties: { ...properties },
    ...(required && required.length > 0 ? { required: [...required] } : {}),
  };
}

/** Annotations presets keyed by the registry hint (spec 232 mapping). */
export function annotationsFor(
  hint: Capability["hints"],
): ToolAnnotations | null {
  switch (hint) {
    case "read":
      return READ_ONLY_ANNOTATIONS;
    case "additive":
      return ADDITIVE_WRITE_ANNOTATIONS;
    case "additive-nonidempotent":
      return { ...ADDITIVE_WRITE_ANNOTATIONS, idempotentHint: false };
    case "destructive":
      return DESTRUCTIVE_WRITE_ANNOTATIONS;
    case "create":
      return CREATE_ANNOTATIONS;
    case "attach":
      return SESSION_ATTACH_ANNOTATIONS;
    default:
      return null;
  }
}

export function hintLabel(cap: Capability): string {
  switch (cap.hints) {
    case "read":
      return "RO";
    case "additive":
    case "additive-nonidempotent":
      return "AW";
    case "destructive":
      return "DW";
    case "create":
      return "CR";
    case "attach":
      return "AW";
    default:
      return "—";
  }
}

export function isWriteCapability(cap: Capability): boolean {
  if (cap.stem === "index_vault") return false;
  return (
    cap.hints === "additive" ||
    cap.hints === "additive-nonidempotent" ||
    cap.hints === "destructive" ||
    cap.hints === "create"
  );
}

export interface WaiverRow {
  stem: string;
  surface: ToolSurface;
  reason: string;
}

export function waiverTable(): WaiverRow[] {
  const rows: WaiverRow[] = [];
  for (const cap of CAPABILITIES as readonly Capability[]) {
    for (const surface of ["cli", "mcp", "lm"] as const) {
      if (!cap[surface]) {
        rows.push({
          stem: cap.stem,
          surface,
          reason: cap.waivers[surface] ?? "",
        });
      }
    }
  }
  return rows;
}

/** Every surface name for one capability (missing ones are waived). */
export function surfaceNames(cap: Capability): {
  cli?: string;
  mcp?: string;
  lm?: string;
} {
  return {
    ...(cap.cli ? { cli: `flow ${cliCommandOf(cap)}` } : {}),
    ...(cap.mcp ? { mcp: toolNameOf(cap.stem) } : {}),
    ...(cap.lm ? { lm: toolNameOf(cap.stem) } : {}),
  };
}
