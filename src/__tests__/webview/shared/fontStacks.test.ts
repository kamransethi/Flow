/**
 * Spec 105 (webview-architecture-consolidation) User Story 5: FONT_STACKS
 * used to be duplicated verbatim in webviewSettings.ts and
 * spreadsheet-panel/index.tsx. This is now the single definition both
 * import from.
 */
import * as fs from "fs";
import * as path from "path";
import {
  CODE_FONT_STACK,
  FONT_STACKS,
  UI_FONT_STACK,
} from "../../../webview/shared/fontStacks";
import { SETTINGS_REGISTRY } from "../../../config/settingsRegistry";

describe("FONT_STACKS", () => {
  it("has a CSS font-family stack for every font offered in Settings → Editor", () => {
    const offeredFonts = [
      "Segoe UI",
      "Arial Nova",
      "Inter",
      "Helvetica Neue",
      "Georgia",
      "Cambria",
      "Palatino Linotype",
      "Charter",
      "Consolas",
      "Cascadia Code",
      "Fira Code",
      "IBM Plex Mono",
    ];
    for (const font of offeredFonts) {
      expect(FONT_STACKS[font]).toBeDefined();
      expect(FONT_STACKS[font]).toContain(font.split(" ")[0]);
    }
  });
});

describe("Flow font defaults", () => {
  const scales = fs.readFileSync(
    path.resolve(__dirname, "../../../webview/shared/tokens/scales.css"),
    "utf8",
  );
  const token = (name: string) =>
    new RegExp(`${name}:\\s*([^;]+);`).exec(scales)?.[1].trim();

  it("tokens and FONT_STACKS agree on one UI stack and one code stack", () => {
    expect(token("--font-stack-sans")).toBe(UI_FONT_STACK);
    expect(token("--font-stack-mono")).toBe(CODE_FONT_STACK);
    expect(FONT_STACKS.Inter).toBe(UI_FONT_STACK);
    expect(FONT_STACKS["IBM Plex Mono"]).toBe(CODE_FONT_STACK);
  });

  it("settings default to Inter for UI fonts and IBM Plex Mono for code", () => {
    const def = (key: string) =>
      SETTINGS_REGISTRY.find((s) => s.key === key)?.default;
    expect(def("fontHeading")).toBe("Inter");
    expect(def("fontBody")).toBe("Inter");
    expect(def("fontCode")).toBe("IBM Plex Mono");
  });
});
