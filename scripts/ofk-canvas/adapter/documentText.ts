// Pure text <-> document helpers for the host-backed repository.

/** Canonical file text: 2-space JSON and a trailing newline, so a save never churns the diff. */
export function canonicalText(document: unknown): string {
  return `${JSON.stringify(document, null, 2)}\n`;
}

export type TextOutcome =
  | { readonly kind: "empty" }
  | { readonly kind: "json"; readonly value: unknown }
  | { readonly kind: "invalid"; readonly message: string };

/** Blank text means a new empty document; anything else must be JSON (the caller validates the scene). */
export function interpretText(text: string): TextOutcome {
  if (text.trim() === "") return { kind: "empty" };
  try {
    return { kind: "json", value: JSON.parse(text) };
  } catch (error) {
    return {
      kind: "invalid",
      message: error instanceof Error ? error.message : String(error),
    };
  }
}
