/** @jest-environment node */

/**
 * Icon catalog behind the unknown-panel-icon lint rule (spec 121, FR-030).
 * Built from the generated `dist/icons/index.json` (spec 121 § C2).
 */

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  createIconCatalog,
  iconIndexPath,
  loadIconCatalog,
  loadIconCatalogSync,
  resetIconCatalogCache,
} from "../../../services/markdownSyntax/iconCatalog";
import { ICON_INDEX_FIXTURE } from "../../fixtures/iconIndex";

describe("createIconCatalog", () => {
  const catalog = createIconCatalog(ICON_INDEX_FIXTURE);

  it("builds a catalog from a valid index", () => {
    expect(catalog).not.toBeNull();
  });

  it("knows codicons by bare name", () => {
    expect(catalog?.isKnownIcon({ set: "codicon", name: "check" })).toBe(true);
    expect(catalog?.isKnownIcon({ set: "codicon", name: "chek" })).toBe(false);
  });

  it("knows Phosphor weights only when the mask has the weight bit", () => {
    expect(catalog?.isKnownIcon({ set: "ph", name: "rocket" })).toBe(true);
    expect(catalog?.isKnownIcon({ set: "ph", name: "rocket-bold" })).toBe(true);
    expect(catalog?.isKnownIcon({ set: "ph", name: "rocket-thin" })).toBe(
      false,
    );
    expect(catalog?.isKnownIcon({ set: "ph", name: "rockt" })).toBe(false);
  });

  it("treats a Phosphor base name ending in a weight word as a base name", () => {
    expect(catalog?.isKnownIcon({ set: "ph", name: "traffic-light" })).toBe(
      true,
    );
    expect(
      catalog?.isKnownIcon({ set: "ph", name: "traffic-light-bold" }),
    ).toBe(false);
  });

  it("knows Font Awesome icons per set", () => {
    expect(catalog?.isKnownIcon({ set: "fa6-solid", name: "house" })).toBe(
      true,
    );
    expect(catalog?.isKnownIcon({ set: "fa6-regular", name: "house" })).toBe(
      false,
    );
  });

  it("does not know an icon from a set missing from the index", () => {
    expect(catalog?.isKnownIcon({ set: "fa6-brands", name: "github" })).toBe(
      false,
    );
  });

  it("ignores codicon names in other sets' tables", () => {
    expect(catalog?.isKnownIcon({ set: "fa6-solid", name: "check" })).toBe(
      false,
    );
  });

  describe("index.extra (aliases / hidden names that render but are not pickable)", () => {
    const withExtra = createIconCatalog({
      ...ICON_INDEX_FIXTURE,
      extra: {
        ph: ["rocket-launch-old", "rocket-thin"],
        "fa6-solid": ["home"],
      },
    });

    it("treats extra names as known, including full Phosphor weight names", () => {
      expect(
        withExtra?.isKnownIcon({ set: "ph", name: "rocket-launch-old" }),
      ).toBe(true);
      // Not in rocket's weight mask, but listed as an extra glyph name.
      expect(withExtra?.isKnownIcon({ set: "ph", name: "rocket-thin" })).toBe(
        true,
      );
      expect(withExtra?.isKnownIcon({ set: "fa6-solid", name: "home" })).toBe(
        true,
      );
    });

    it("keeps extra names scoped to their own set", () => {
      expect(withExtra?.isKnownIcon({ set: "fa6-regular", name: "home" })).toBe(
        false,
      );
      expect(withExtra?.isKnownIcon({ set: "ph", name: "home" })).toBe(false);
    });

    it("ignores a malformed extra field without rejecting the index", () => {
      const c = createIconCatalog({
        ...ICON_INDEX_FIXTURE,
        extra: { ph: "nope", mdi: ["home"], "fa6-solid": [5, "home"] },
      });
      expect(c?.isKnownIcon({ set: "codicon", name: "check" })).toBe(true);
      expect(c?.isKnownIcon({ set: "fa6-solid", name: "home" })).toBe(true);
      expect(
        createIconCatalog({ ...ICON_INDEX_FIXTURE, extra: 7 }),
      ).not.toBeNull();
    });
  });

  it.each([
    ["null", null],
    ["a string", "nope"],
    ["wrong version", { ...ICON_INDEX_FIXTURE, version: 2 }],
    ["missing icons", { version: 1, sets: [] }],
    ["an empty icon list", { version: 1, sets: [], icons: [] }],
  ])("returns null for %s", (_label, input) => {
    expect(createIconCatalog(input)).toBeNull();
  });

  it("skips malformed tuples but keeps valid ones", () => {
    const c = createIconCatalog({
      version: 1,
      sets: [],
      icons: [
        ["codicon", 5, "", "", 0],
        "junk",
        ["codicon", "check", "", "", 0],
      ],
    });
    expect(c?.isKnownIcon({ set: "codicon", name: "check" })).toBe(true);
  });
});

describe("icon index loaders", () => {
  let dir: string;

  beforeEach(() => {
    resetIconCatalogCache();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "icon-catalog-"));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  function writeIndex(content: string): string {
    const file = iconIndexPath(dir);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
    return file;
  }

  it("resolves <distDir>/icons/index.json", () => {
    expect(iconIndexPath("/ext/dist")).toBe(
      path.join("/ext/dist", "icons", "index.json"),
    );
  });

  it("loads the index synchronously and caches the result", () => {
    const file = writeIndex(JSON.stringify(ICON_INDEX_FIXTURE));
    const first = loadIconCatalogSync(file);
    expect(first?.isKnownIcon({ set: "codicon", name: "check" })).toBe(true);
    fs.rmSync(file);
    expect(loadIconCatalogSync(file)).toBe(first);
  });

  it("loads the index asynchronously and shares the cache", async () => {
    const file = writeIndex(JSON.stringify(ICON_INDEX_FIXTURE));
    const first = await loadIconCatalog(file);
    expect(first?.isKnownIcon({ set: "ph", name: "rocket-bold" })).toBe(true);
    expect(loadIconCatalogSync(file)).toBe(first);
  });

  it("returns null when the index is missing", async () => {
    const file = iconIndexPath(dir);
    expect(loadIconCatalogSync(file)).toBeNull();
    expect(await loadIconCatalog(file)).toBeNull();
  });

  it("returns null when the index is not valid JSON", async () => {
    const file = writeIndex("{ not json");
    expect(await loadIconCatalog(file)).toBeNull();
  });
});
