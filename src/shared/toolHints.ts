/**
 * Shared MCP tool-hint annotations (spec 232): all four hints always declared.
 * Dependency-free so both the LM catalog and the headless CLI MCP adapter can
 * import it; hints are declarations only and change no tool behaviour.
 */

export interface ToolAnnotations {
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
}

/** Local read tools: no workspace writes, no network. */
export const READ_ONLY_ANNOTATIONS: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

/** Destructive rewrites whose repeat leaves the same content. */
export const DESTRUCTIVE_WRITE_ANNOTATIONS: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true,
  openWorldHint: false,
};

/** Non-destructive writes that skip already-present targets. */
export const ADDITIVE_WRITE_ANNOTATIONS: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

/** Non-destructive writes that fail or duplicate on repeat. */
export const CREATE_ANNOTATIONS: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
};

/** Session-only vault attach: repeat returns an "already attached" error. */
export const SESSION_ATTACH_ANNOTATIONS: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
};
