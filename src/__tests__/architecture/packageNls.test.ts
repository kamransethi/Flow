/** @jest-environment node */
/**
 * package.json keeps every visible string behind a %placeholder% resolved by
 * package.nls.json, and those strings follow the product naming rules.
 */
import * as fs from "fs";
import * as path from "path";
import { PRODUCT } from "../../shared/productIdentity";

const root = path.resolve(__dirname, "../../..");
const pkgRaw = fs.readFileSync(path.join(root, "package.json"), "utf8");
const pkg = JSON.parse(pkgRaw) as {
  contributes: { commands: { command: string; title: string }[] };
};
const nls = JSON.parse(
  fs.readFileSync(path.join(root, "package.nls.json"), "utf8"),
) as Record<string, string>;

const usedKeys = new Set(
  [...pkgRaw.matchAll(/"%([^%"]+)%"/g)].map((m) => m[1]),
);

describe("package.nls.json", () => {
  it("defines every placeholder used in package.json", () => {
    const missing = [...usedKeys].filter((k) => !(k in nls));
    expect(missing).toEqual([]);
  });

  it("has no keys that package.json does not use", () => {
    const unused = Object.keys(nls).filter((k) => !usedKeys.has(k));
    expect(unused).toEqual([]);
  });

  it("matches the product identity", () => {
    expect(nls.displayName).toBe(
      "Flow Studio - Visual Markdown, Diagrams and Knowledge Management",
    );
    expect(nls["category.flow"]).toBe(PRODUCT.commandCategory);
  });

  it("is shipped in the .vsix", () => {
    const ignore = fs.readFileSync(path.join(root, ".vscodeignore"), "utf8");
    expect(ignore.split("\n")).toContain("!package.nls.json");
  });

  it("gives every command a title with no product prefix", () => {
    for (const { command, title } of pkg.contributes.commands) {
      const resolved = nls[title.replace(/%/g, "")];
      expect(resolved).toBeDefined();
      expect(resolved).not.toMatch(/Flow:/);
      expect(command).toBeTruthy();
    }
  });
});
