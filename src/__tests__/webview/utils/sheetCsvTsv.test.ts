import {
  parseCsvRows,
  serializeCsvRows,
  TSV_DELIMITER,
} from "../../../webview/utils/sheetCsv";

describe("sheetCsv with a tab delimiter (TSV)", () => {
  it("splits on tabs and leaves commas inside cells alone", () => {
    expect(parseCsvRows("id\tname\n1\ta, b\n", TSV_DELIMITER)).toEqual([
      ["id", "name"],
      ["1", "a, b"],
    ]);
  });

  it("still splits on commas by default for CSV callers", () => {
    expect(parseCsvRows("a,b\n1,2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("serializes with tabs and does not quote commas", () => {
    expect(
      serializeCsvRows(
        [
          ["id", "name"],
          ["1", "a, b"],
        ],
        TSV_DELIMITER,
      ),
    ).toBe("id\tname\n1\ta, b");
  });

  it("quotes cells that contain a tab, quote or newline", () => {
    const rows = [["a\tb", 'say "hi"', "line1\nline2"]];
    const text = serializeCsvRows(rows, TSV_DELIMITER);
    expect(text).toBe('"a\tb"\t"say ""hi"""\t"line1\nline2"');
    expect(parseCsvRows(text, TSV_DELIMITER)).toEqual(rows);
  });

  it("keeps a trailing empty cell on the last row", () => {
    expect(parseCsvRows("a\t", TSV_DELIMITER)).toEqual([["a", ""]]);
  });
});
