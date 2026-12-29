/**
 * Derived LM tool catalog (spec 247): every flow_* LM tool comes from the
 * canonical registry in `./toolRegistry`. The generator renders
 * `package.json` `contributes.languageModelTools` from the registry and the
 * LM handler map keys on `ToolName`. No hand-written copy lives here.
 */

import {
  annotationsFor,
  inputSchemaOf,
  lmCapabilities,
  referenceNameOf,
  toolNameOf,
  type CapabilityStem,
  type LmStem,
  type LmToolName,
  type ToolAnnotations,
} from "./toolRegistry";

export type { ToolAnnotations };
export type ToolName = LmToolName;

export interface ToolCatalogEntry {
  name: ToolName;
  toolReferenceName: string;
  displayName: string;
  modelDescription: string;
  icon: string;
  annotations: ToolAnnotations;
  inputSchema: ReturnType<typeof inputSchemaOf>;
}

export const TOOL_CATALOG: readonly ToolCatalogEntry[] = lmCapabilities().map(
  (cap) => ({
    name: toolNameOf(cap.stem) as ToolName,
    toolReferenceName: referenceNameOf(cap.stem),
    displayName: cap.lmDisplayName,
    modelDescription: cap.description,
    icon: cap.lmIcon,
    annotations: annotationsFor(cap.hints) ?? {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: inputSchemaOf(cap),
  }),
);

export const LM_TOOL_STEMS = lmCapabilities().map((cap) => cap.stem);

/** True when `stem` is one of the registry capability stems. */
export function isCapabilityStem(value: string): value is CapabilityStem {
  return LM_TOOL_STEMS.includes(value as LmStem);
}
