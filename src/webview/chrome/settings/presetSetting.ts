/**
 * Named presets for a numeric setting (spec 144): which preset a stored value
 * selects, or "custom" when it matches none.
 */
export interface NumberPreset {
  value: number;
  label: string;
  /** Also match every stored value at or above this one. */
  from?: number;
}

export const CUSTOM_PRESET = "custom";

/** The preset (as a string value) that `current` selects, else "custom". */
export function selectedPreset(
  current: number,
  presets: readonly NumberPreset[],
): string {
  const hit = presets.find(
    (p) => current === p.value || (p.from !== undefined && current >= p.from),
  );
  return hit ? String(hit.value) : CUSTOM_PRESET;
}
