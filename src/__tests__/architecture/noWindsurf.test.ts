/** @jest-environment node */
/**
 * Windsurf is not a supported client (spec 148, item 7): no live source, CSS
 * or JSON under src/ may mention it, so a client entry, detection branch or
 * copy line cannot come back. Tests and generated harness bundles are exempt.
 */
import * as fs from "fs";
import * as path from "path";

const root = path.resolve(__dirname, "../../..");

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "__tests__" || e.name === "__mocks__") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|css|json|js)$/.test(e.name)) out.push(p);
  }
  return out;
}

describe("no Windsurf in live source", () => {
  it("finds no windsurf or codeium reference under src/ (outside tests)", () => {
    const hits = walk(path.join(root, "src"))
      .filter((f) => /windsurf|\.codeium/i.test(fs.readFileSync(f, "utf8")))
      .map((f) => path.relative(root, f));
    expect(hits).toEqual([]);
  });
});
