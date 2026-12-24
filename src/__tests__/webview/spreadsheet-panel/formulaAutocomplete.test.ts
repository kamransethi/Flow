/**
 * Tests for formulaAutocomplete.ts.
 *
 * Autocomplete matching/insertion logic was removed — IronCalc's own
 * toolbar (@ironcalc/workbook 0.8.3) already provides live formula
 * signature help while typing, so Flow no longer duplicates it. Only the
 * static FUNCTION_REGISTRY remains, backing the "?" Formula Reference
 * help modal.
 */

import { FUNCTION_REGISTRY } from "../../../webview/spreadsheet-panel/formulaAutocomplete";

describe("FUNCTION_REGISTRY", () => {
  it("includes core spreadsheet functions", () => {
    const names = Object.keys(FUNCTION_REGISTRY);

    expect(names).toContain("SUM");
    expect(names).toContain("AVERAGE");
    expect(names).toContain("IF");
    expect(names).toContain("VLOOKUP");
    expect(names).toContain("INDEX");
    expect(names).toContain("MATCH");
  });

  it("includes IronCalc-specific extended functions", () => {
    const names = Object.keys(FUNCTION_REGISTRY);

    expect(names).toContain("SUBTOTAL");
    expect(names).toContain("RANDBETWEEN");
    expect(names).toContain("SUMIFS");
    expect(names).toContain("IFERROR");
  });

  it("every function has a category, description, and signature", () => {
    for (const [name, meta] of Object.entries(FUNCTION_REGISTRY)) {
      expect(typeof meta.category).toBe("string");
      expect(meta.category.length).toBeGreaterThan(0);
      expect(typeof meta.description).toBe("string");
      expect(meta.description.length).toBeGreaterThan(0);
      expect(typeof meta.signature).toBe("string");
      expect(meta.signature).toContain(name);
    }
  });
});
