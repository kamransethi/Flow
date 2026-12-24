import { describe, expect, it } from "@jest/globals";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { fixBrokenLink, WriteToolError } from "../../../core/graph/writeTools";

describe("fixBrokenLink honours the Link Guardian ignore list (spec 155)", () => {
  const setup = () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), "fbl-ignore-"));
    fs.mkdirSync(path.join(ws, "docs", "site"), { recursive: true });
    fs.writeFileSync(path.join(ws, "docs", "site", "a.md"), "[[old]]\n");
    fs.writeFileSync(path.join(ws, "b.md"), "[[old]]\n");
    fs.writeFileSync(path.join(ws, "new.md"), "# New\n");
    return ws;
  };
  const input = (file: string) => ({
    file,
    target: "old",
    replacement: "new",
  });

  it("refuses an ignored file, names the setting and leaves it byte-identical", () => {
    const ws = setup();
    const file = "docs/site/a.md";
    expect(() => fixBrokenLink(ws, input(file), "docs/site/")).toThrow(
      WriteToolError,
    );
    expect(() => fixBrokenLink(ws, input(file), "docs/site/")).toThrow(
      /linkGuardian\.ignore/,
    );
    expect(fs.readFileSync(path.join(ws, file), "utf8")).toBe("[[old]]\n");
  });

  it("still edits a file that is not on the list", () => {
    const ws = setup();
    fixBrokenLink(ws, input("b.md"), "docs/site/");
    expect(fs.readFileSync(path.join(ws, "b.md"), "utf8")).toBe("[[new]]\n");
  });

  it("treats no list (no graph file or field) as an empty list", () => {
    const ws = setup();
    fixBrokenLink(ws, input("docs/site/a.md"));
    expect(fs.readFileSync(path.join(ws, "docs/site/a.md"), "utf8")).toBe(
      "[[new]]\n",
    );
  });
});
