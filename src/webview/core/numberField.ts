/**
 * Pure helpers for the shared number field (React `NumberInput`, DOM
 * `createNumberInput`, and `type: "number"` dialog fields). Text is parsed here
 * so an emptied or half-typed field becomes `null`, never NaN.
 */

export interface NumberRules {
  min?: number;
  max?: number;
  step?: number;
  /** Whole numbers only. Also selects the numeric on-screen keyboard. */
  integer?: boolean;
}

/** `null` for empty or non-numeric text. */
export function parseNumberText(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

function rangeMessage(rules: NumberRules): string {
  const noun = rules.integer ? "whole number" : "number";
  const { min, max } = rules;
  if (min !== undefined && max !== undefined) {
    return `Enter a ${noun} between ${min} and ${max}`;
  }
  if (min !== undefined) return `Enter a ${noun} of ${min} or more`;
  if (max !== undefined) return `Enter a ${noun} of ${max} or less`;
  return `Enter a ${noun}`;
}

/** Error message for non-empty text, or undefined when it is valid. Empty text is the caller's `required` rule. */
export function validateNumberText(
  raw: string,
  rules: NumberRules,
): string | undefined {
  if (raw.trim() === "") return undefined;
  const value = parseNumberText(raw);
  if (value === null) return rangeMessage(rules);
  if (rules.integer && !Number.isInteger(value)) return rangeMessage(rules);
  if (rules.min !== undefined && value < rules.min) return rangeMessage(rules);
  if (rules.max !== undefined && value > rules.max) return rangeMessage(rules);
  return undefined;
}

export interface NumberInputAttrs {
  inputMode: "numeric" | "decimal";
  min?: number;
  max?: number;
  step: number | "any";
}

export function numberInputAttrs(rules: NumberRules): NumberInputAttrs {
  return {
    inputMode: rules.integer ? "numeric" : "decimal",
    min: rules.min,
    max: rules.max,
    step: rules.step ?? (rules.integer ? 1 : "any"),
  };
}
