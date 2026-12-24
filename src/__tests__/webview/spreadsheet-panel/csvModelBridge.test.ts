// Minimal fake IronCalc Model — real construction requires the WASM
// module, which is ESM and cannot be parsed by Jest's CJS transform at
// all (not just "too heavy"). jest.mock (hoisted above imports) replaces
// the module before it is ever resolved/parsed.
const cells = new Map<string, string>(); // "r,c" -> raw content set via setUserInput

const fakeModel = {
  pauseEvaluation: jest.fn(),
  resumeEvaluation: jest.fn(),
  evaluate: jest.fn(),
  setUserInput: jest.fn(
    (_sheet: number, r: number, c: number, value: string) => {
      cells.set(`${r},${c}`, value);
    },
  ),
  getCellContent: jest.fn(
    (_sheet: number, r: number, c: number) => cells.get(`${r},${c}`) ?? "",
  ),
  getFormattedCellValue: jest.fn(
    (_sheet: number, r: number, c: number) => cells.get(`${r},${c}`) ?? "",
  ),
  getCellStyle: jest.fn(() => ({
    font: {},
    fill: { pattern_type: "none" },
    num_fmt: "general",
    alignment: {},
  })),
  getFrozenRowsCount: jest.fn(() => 0),
  getFrozenColumnsCount: jest.fn(() => 0),
  getRowsWithData: jest.fn((_sheet: number, c: number) => {
    const rows: number[] = [];
    for (const key of cells.keys()) {
      const [r, col] = key.split(",").map(Number);
      if (col === c) rows.push(r);
    }
    return rows;
  }),
};

jest.mock("@ironcalc/wasm", () => ({
  Model: jest.fn(() => fakeModel),
  BorderType: { Left: 0, Right: 1, Top: 2, Bottom: 3 },
}));

import {
  buildModelFromCsv,
  exportCsvFromModel,
  exportMetaFromModel,
} from "../../../webview/spreadsheet-panel/csvModelBridge";

describe("csvModelBridge — formulas stored directly in CSV", () => {
  beforeEach(() => {
    cells.clear();
    jest.clearAllMocks();
  });

  it("buildModelFromCsv sets a formula cell's raw text via a single setUserInput pass, no meta needed", () => {
    buildModelFromCsv("Item,Total\nWidget,=A2");

    expect(fakeModel.setUserInput).toHaveBeenCalledWith(0, 2, 2, "=A2");
    // Only ONE pass over the cells — no second "restore formulas from meta" call.
    const formulaCellCalls = (
      fakeModel.setUserInput as jest.Mock
    ).mock.calls.filter((call) => call[3] === "=A2");
    expect(formulaCellCalls.length).toBe(1);
  });

  it("exportCsvFromModel exports raw cell content, not the computed/formatted value, for formula cells", () => {
    cells.set("1,1", "Item");
    cells.set("1,2", "Total");
    cells.set("2,1", "Widget");
    cells.set("2,2", "=A2");

    const csv = exportCsvFromModel(fakeModel as any);

    expect(csv).toBe("Item,Total\nWidget,=A2");
    expect(fakeModel.getFormattedCellValue).not.toHaveBeenCalled();
  });

  it("SheetCellMeta / exportMetaFromModel output never contains a formula field", () => {
    cells.set("1,1", "=SUM(A1:A2)");

    const meta = exportMetaFromModel(fakeModel as any);

    // No cells have non-default styles, so meta is null — but critically,
    // even if it weren't, the type no longer has a formula field at all
    // (compile-time enforced by the SheetCellMeta interface change).
    expect(meta).toBeNull();
  });
});
