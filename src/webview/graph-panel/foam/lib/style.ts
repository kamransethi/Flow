import type { GraphStyle } from "../protocol";
import type { ResolvedStyle } from "./types";

/**
 * Merges two GraphStyles, with `patch` taking precedence over `base`.
 */
export function mergeStyles(
  base: GraphStyle | null,
  patch: GraphStyle,
): GraphStyle {
  return {
    ...base,
    ...patch,
    style: { ...base?.style, ...patch?.style },
  };
}

/**
 * Resolves a GraphStyle into a fully-populated ResolvedStyle by merging
 * user-supplied values on top of the provided defaults.
 */
export function resolveStyle(
  payload: GraphStyle | null,
  defaults: ResolvedStyle,
): ResolvedStyle {
  if (!payload) return defaults;
  const node = { ...defaults.node };
  for (const [key, value] of Object.entries(payload.style?.node ?? {})) {
    if (value !== undefined) node[key] = value;
  }
  return {
    ...defaults,
    ...payload.style,
    lineColor:
      payload.style?.lineColor ||
      payload.style?.node?.note ||
      defaults.lineColor,
    node,
    colorMode: payload.colorMode ?? defaults.colorMode,
    groups: payload.groups ?? defaults.groups,
  };
}
