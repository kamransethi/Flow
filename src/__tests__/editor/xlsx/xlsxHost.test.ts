/**
 * Real-engine coverage for the .xlsx <-> IronCalc ic-byte bridge.
 *
 * This regression test protects the reason .xlsx is now the default sidecar
 * format: the old field-by-field WorkbookData bridge dropped properties it
 * did not know about. The source workbook is authored (and the result read
 * back) with the native @ironcalc/nodejs engine, a different build from the
 * wasm engine under test, so these also prove the two interoperate. The
 * assertions: values, formulas, style, column width, frozen panes and
 * multiple sheets stay intact.
 */

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { Model } from "@ironcalc/nodejs";
import {
  createEmptyXlsx,
  isTsvPath,
  isXlsxPath,
  readXlsxAsIcBase64,
  writeIcBase64AsXlsx,
} from "../../../editor/xlsx/xlsxHost";

describe("xlsxHost — .xlsx <-> ic bytes round trip", () => {
  let tmpDir: string;
  let sourcePath: string;
  let outputPath: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "xlsxhost-test-"));
    sourcePath = path.join(tmpDir, "source.xlsx");
    outputPath = path.join(tmpDir, "output.xlsx");
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function writeStyledSourceWorkbook(): void {
    const model = new Model("Input", "en", "UTC", "en");
    model.renameSheet(0, "Data");
    model.setUserInput(0, 1, 1, "Item");
    model.setUserInput(0, 1, 2, "Amount");
    model.setUserInput(0, 2, 1, "Widget");
    model.setUserInput(0, 2, 2, "10");
    model.setUserInput(0, 3, 1, "Gadget");
    model.setUserInput(0, 3, 2, "20");
    model.setUserInput(0, 4, 2, "=SUM(B2:B3)");
    const headerStyle = model.getCellStyle(0, 1, 1);
    headerStyle.font.b = true;
    headerStyle.fill.color = "#FFEE00";
    model.setCellStyle(0, 1, 1, headerStyle);
    model.setColumnWidth(0, 1, 222);
    model.setFrozenRowsCount(0, 1);

    model.addSheet("Summary");
    model.setUserInput(1, 1, 1, "Total");
    model.setUserInput(1, 1, 2, "=Data!B4*2");
    model.evaluate();
    model.saveToXlsx(sourcePath);
  }

  it("preserves workbook fidelity through ic bytes", () => {
    writeStyledSourceWorkbook();

    const icBase64 = readXlsxAsIcBase64(sourcePath);
    writeIcBase64AsXlsx(outputPath, icBase64);

    const output = Model.fromXlsx(outputPath, "en", "UTC", "en");
    output.evaluate();

    expect(output.getWorksheetsProperties()).toHaveLength(2);
    expect(output.getWorksheetsProperties()[0]?.name).toBe("Data");
    expect(output.getWorksheetsProperties()[1]?.name).toBe("Summary");
    expect(output.getCellContent(0, 4, 2)).toBe("=SUM(B2:B3)");
    expect(output.getFormattedCellValue(1, 1, 2)).toBe("60");
    expect(output.getCellStyle(0, 1, 1).font.b).toBe(true);
    expect(output.getCellStyle(0, 1, 1).fill.color).toBe("#FFEE00");
    expect(output.getColumnWidth(0, 1)).toBe(222);
    expect(output.getFrozenRowsCount(0)).toBe(1);
  });

  it("creates a valid empty .xlsx workbook", () => {
    createEmptyXlsx(sourcePath, "Budget");

    const model = Model.fromXlsx(sourcePath, "en", "UTC", "en");
    expect(model.getWorksheetsProperties()[0]?.name).toBe("Budget");
  });

  it("recognizes .xlsx paths without treating .csv as Excel", () => {
    expect(isXlsxPath("Budget.XLSX")).toBe(true);
    expect(isXlsxPath("Budget.csv")).toBe(false);
    expect(isTsvPath("screens.TSV")).toBe(true);
    expect(isTsvPath("screens.csv")).toBe(false);
  });

  // Every save after a sidecar's first write is an overwrite (embedded grid
  // autosave, full-panel Save, Explorer Save), so replacing an existing
  // file must work.
  it("writeIcBase64AsXlsx overwrites a file that already exists", () => {
    writeStyledSourceWorkbook();
    const icBase64 = readXlsxAsIcBase64(sourcePath);

    // First write: outputPath does not exist yet.
    writeIcBase64AsXlsx(outputPath, icBase64);
    // Second write: outputPath now exists.
    expect(() => writeIcBase64AsXlsx(outputPath, icBase64)).not.toThrow();

    const output = Model.fromXlsx(outputPath, "en", "UTC", "en");
    expect(output.getCellContent(0, 1, 1)).toBe("Item");
  });

  it("createEmptyXlsx overwrites a file that already exists", () => {
    createEmptyXlsx(sourcePath, "Budget");

    expect(() => createEmptyXlsx(sourcePath, "Budget2")).not.toThrow();

    const model = Model.fromXlsx(sourcePath, "en", "UTC", "en");
    expect(model.getWorksheetsProperties()[0]?.name).toBe("Budget2");
  });

  it("does not leave a stray .tmp file behind after an overwrite", () => {
    createEmptyXlsx(sourcePath, "Budget");
    createEmptyXlsx(sourcePath, "Budget2");

    const leftovers = fs.readdirSync(tmpDir).filter((f) => f.endsWith(".tmp"));
    expect(leftovers).toEqual([]);
  });
});
