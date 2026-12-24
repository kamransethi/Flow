/**
 * AI refine modes (spec 124 FR-023, T414): every label is sentence case, and
 * the menu order is Custom, a separator, then the built-in modes.
 */
import {
  AI_REFINE_MODES,
  CUSTOM_REFINE_ENTRY,
  getPromptForMode,
  getRefineMenuItems,
  isSeparator,
} from "../../shared/aiModes";

/** First letter upper case; no later word starts with a capital. */
function isSentenceCase(label: string): boolean {
  const words = label.split(/\s+/);
  return (
    /^[A-Z]/.test(words[0] ?? "") &&
    words.slice(1).every((word) => !/^[A-Z]/.test(word))
  );
}

describe("AI refine modes", () => {
  it.each([CUSTOM_REFINE_ENTRY, ...AI_REFINE_MODES].map((m) => [m.label]))(
    "labels %s in sentence case",
    (label) => {
      expect(isSentenceCase(label)).toBe(true);
    },
  );

  it("labels the tone modes More formal and More casual", () => {
    expect(AI_REFINE_MODES.map((m) => m.label)).toEqual(
      expect.arrayContaining(["More formal", "More casual"]),
    );
  });

  it("lists Custom, a separator, then the built-in modes", () => {
    const items = getRefineMenuItems();
    expect(items[0]).toBe(CUSTOM_REFINE_ENTRY);
    expect(isSeparator(items[1]!)).toBe(true);
    expect(items.slice(2)).toEqual([...AI_REFINE_MODES]);
  });

  it("keeps the wire keys and prompts, with a fallback for unknown modes", () => {
    expect(getPromptForMode("formal")).toMatch(/formal/);
    expect(getPromptForMode("unknown")).toBe(
      "Refine the following text (unknown):",
    );
  });
});
