/**
 * Regression: the spreadsheet panel's "Formula reference" button rendered as
 * an empty square because its bundle never loaded the codicon font. Each
 * panel bundle is separate, so a panel that renders `<Icon>` / `<IconButton>`
 * with a codicon name must import shared/codicons.css itself.
 */

import * as fs from "fs";
import * as path from "path";

const WEBVIEW = path.join(__dirname, "../../../webview");

function read(rel: string): string {
  return fs.readFileSync(path.join(WEBVIEW, rel), "utf8");
}

describe("panel bundles that render codicon icons load the codicon CSS", () => {
  it("spreadsheet panel renders a codicon help button", () => {
    expect(read("spreadsheet-panel/SpreadsheetApp.tsx")).toMatch(
      /<IconButton[^>]*icon="question"/s,
    );
  });

  it("spreadsheet panel entry imports shared/codicons.css", () => {
    expect(read("spreadsheet-panel/index.tsx")).toMatch(
      /^import "\.\.\/shared\/codicons\.css";$/m,
    );
  });
});
