import { describe, expect, it } from "@jest/globals";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { fixBrokenLink } from "../../../core/graph/writeTools";

describe("fixBrokenLink leaves code alone", () => {
  const setup = (body: string) => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), "fbl-"));
    fs.writeFileSync(path.join(ws, "a.md"), body);
    fs.writeFileSync(path.join(ws, "new.md"), "# New\n");
    return ws;
  };

  it("replaces real links only and counts them", () => {
    const ws = setup("`[[old]]` [[old]] [x](old)\n```\n[[old]]\n```\n");
    const result = fixBrokenLink(ws, {
      file: "a.md",
      target: "old",
      replacement: "new",
    });
    expect(fs.readFileSync(path.join(ws, "a.md"), "utf8")).toBe(
      "`[[old]]` [[new]] [x](new)\n```\n[[old]]\n```\n",
    );
    expect(result.summary).toContain("2 link(s)");
  });

  it("reports nothing to change when the only match is code", () => {
    const ws = setup("Use `[[old]]` syntax.\n");
    expect(() =>
      fixBrokenLink(ws, { file: "a.md", target: "old", replacement: "new" }),
    ).toThrow(/nothing was changed/);
  });
});
