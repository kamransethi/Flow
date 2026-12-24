/**
 * Covers xlsxHost.ts's lazy-load safety net: if the IronCalc wasm engine
 * cannot be loaded, .xlsx operations fail with a recognizable error and the
 * rest of the extension keeps working. Isolated into its own file so mocking
 * the module's load failure doesn't affect xlsxHost.test.ts's real-engine
 * round-trip coverage.
 */

jest.mock("@ironcalc/wasm-xlsx", () => {
  throw new Error("Cannot instantiate wasm");
});

import {
  createEmptyXlsx,
  readXlsxAsIcBase64,
  writeIcBase64AsXlsx,
  XlsxEngineUnavailableError,
} from "../../../editor/xlsx/xlsxHost";

describe("xlsxHost — engine unavailable", () => {
  it("readXlsxAsIcBase64 throws XlsxEngineUnavailableError instead of the raw loader error", () => {
    expect(() => readXlsxAsIcBase64("/tmp/whatever.xlsx")).toThrow(
      XlsxEngineUnavailableError,
    );
  });

  it("writeIcBase64AsXlsx throws XlsxEngineUnavailableError instead of the raw loader error", () => {
    expect(() => writeIcBase64AsXlsx("/tmp/whatever.xlsx", "AA==")).toThrow(
      XlsxEngineUnavailableError,
    );
  });

  it("the error message names the actual condition, not wasm internals", () => {
    try {
      createEmptyXlsx("/tmp/whatever.xlsx");
      throw new Error("expected createEmptyXlsx to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(XlsxEngineUnavailableError);
      expect((err as Error).message).toMatch(
        /Excel engine could not be loaded/i,
      );
      expect((err as Error).message).toMatch(/\.csv still works/i);
    }
  });
});
