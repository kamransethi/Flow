/** @jest-environment node */
/**
 * No "Bundled install" wording (copy must not claim vendored tools are bundled)
 * and no developer-specific default path in shipped source or manifest strings.
 */
import * as fs from "fs";
import * as path from "path";

const root = path.resolve(__dirname, "../../..");

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "__tests__" || e.name === "__mocks__") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
}

const files = [
  ...walk(path.join(root, "src")),
  path.join(root, "package.nls.json"),
];

function filesMatching(re: RegExp): string[] {
  return files
    .filter((f) => re.test(fs.readFileSync(f, "utf8")))
    .map((f) => path.relative(root, f));
}

describe("copy guards", () => {
  it('has no "bundled install" wording', () => {
    expect(filesMatching(/bundled install/i)).toEqual([]);
  });

  it("has no developer-specific default path", () => {
    expect(filesMatching(/(?:\/Users|\/home)\/\d{6,}\//)).toEqual([]);
  });
});
