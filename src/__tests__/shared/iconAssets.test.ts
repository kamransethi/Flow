/**
 * Build-time icon asset generator (spec 121, FR-040, contract C2).
 *
 * The generator is plain Node (scripts/lib/iconAssets.js) because it runs
 * inside scripts/build-webview.js; it duplicates a few constants from
 * src/shared/iconRef.ts, which the first block pins so they cannot drift.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  ICON_ASSET_DIR,
  ICON_INDEX_FILE,
  ICON_SET_IDS,
  ICON_SET_LABELS,
  PHOSPHOR_WEIGHTS,
  SVG_ICON_SET_IDS,
  iconSetFileName,
  parseIconId,
} from "../../shared/iconRef";

import * as lib from "../../../scripts/lib/iconAssets";
import type {
  GlyphSetFile as GlyphSet,
  IconIndexFile as IconIndex,
  IconifyCollection,
} from "../../../scripts/lib/iconAssets";

describe("iconAssets constants mirror src/shared/iconRef.ts", () => {
  it("duplicated constants are identical", () => {
    expect(lib.ICON_SET_IDS).toEqual([...ICON_SET_IDS]);
    expect(lib.SVG_ICON_SET_IDS).toEqual([...SVG_ICON_SET_IDS]);
    expect(lib.ICON_SET_LABELS).toEqual(ICON_SET_LABELS);
    expect(lib.PHOSPHOR_WEIGHTS).toEqual([...PHOSPHOR_WEIGHTS]);
    expect(lib.ICON_ASSET_DIR).toBe(ICON_ASSET_DIR);
    expect(lib.ICON_INDEX_FILE).toBe(ICON_INDEX_FILE);
    for (const s of SVG_ICON_SET_IDS) {
      expect(lib.iconSetFileName(s)).toBe(iconSetFileName(s));
    }
  });
});

describe("resolveIconifyIcon", () => {
  const collection: IconifyCollection = {
    width: 24,
    height: 24,
    icons: {
      base: { body: '<path d="M0 0"/>' },
      wide: { body: '<path d="M1 1"/>', width: 32 },
      offset: {
        body: '<path d="M2 2"/>',
        left: 2,
        top: 3,
        width: 20,
        height: 18,
      },
      gone: { body: '<path d="M3 3"/>', hidden: true },
    },
    aliases: {
      plain: { parent: "base" },
      chained: { parent: "plain" },
      wideAlias: { parent: "wide", height: 30 },
      flipped: { parent: "base", hFlip: true },
      vflipped: { parent: "base", vFlip: true },
      both: { parent: "base", hFlip: true, vFlip: true },
      rot1: { parent: "base", rotate: 1 },
      rot2: { parent: "rot1", rotate: 1 },
      rotWide: { parent: "wide", rotate: 1 },
      unflip: { parent: "flipped", hFlip: true },
      broken: { parent: "missing" },
      loopA: { parent: "loopB" },
      loopB: { parent: "loopA" },
    },
  };

  it("returns plain icons with default size", () => {
    expect(lib.resolveIconifyIcon(collection, "base")).toEqual({
      body: '<path d="M0 0"/>',
      width: 24,
      height: 24,
    });
  });

  it("resolves alias chains to the parent body", () => {
    expect(lib.resolveIconifyIcon(collection, "chained")?.body).toBe(
      '<path d="M0 0"/>',
    );
  });

  it("alias dimension overrides win over the parent", () => {
    expect(lib.resolveIconifyIcon(collection, "wideAlias")).toEqual({
      body: '<path d="M1 1"/>',
      width: 32,
      height: 30,
    });
  });

  it("bakes hFlip / vFlip into a transform group", () => {
    expect(lib.resolveIconifyIcon(collection, "flipped")?.body).toBe(
      '<g transform="translate(24 0) scale(-1 1)"><path d="M0 0"/></g>',
    );
    expect(lib.resolveIconifyIcon(collection, "vflipped")?.body).toBe(
      '<g transform="translate(0 24) scale(1 -1)"><path d="M0 0"/></g>',
    );
  });

  it("hFlip + vFlip is a 180° rotation", () => {
    expect(lib.resolveIconifyIcon(collection, "both")?.body).toBe(
      '<g transform="rotate(180 12 12)"><path d="M0 0"/></g>',
    );
  });

  it("rotations accumulate along the alias chain", () => {
    expect(lib.resolveIconifyIcon(collection, "rot1")?.body).toBe(
      '<g transform="rotate(90 12 12)"><path d="M0 0"/></g>',
    );
    expect(lib.resolveIconifyIcon(collection, "rot2")?.body).toBe(
      '<g transform="rotate(180 12 12)"><path d="M0 0"/></g>',
    );
  });

  it("a quarter turn swaps width and height", () => {
    expect(lib.resolveIconifyIcon(collection, "rotWide")).toEqual({
      body: '<g transform="rotate(90 12 12)"><path d="M1 1"/></g>',
      width: 24,
      height: 32,
    });
  });

  it("flips along the chain cancel out", () => {
    expect(lib.resolveIconifyIcon(collection, "unflip")?.body).toBe(
      '<path d="M0 0"/>',
    );
  });

  it("left/top viewBox offsets are folded into a translate", () => {
    expect(lib.resolveIconifyIcon(collection, "offset")).toEqual({
      body: '<g transform="translate(-2 -3)"><path d="M2 2"/></g>',
      width: 20,
      height: 18,
    });
  });

  it("missing parents and cycles resolve to null", () => {
    expect(lib.resolveIconifyIcon(collection, "broken")).toBeNull();
    expect(lib.resolveIconifyIcon(collection, "loopA")).toBeNull();
    expect(lib.resolveIconifyIcon(collection, "nope")).toBeNull();
  });

  it("buildGlyphSet keeps every resolvable name and omits default sizes", () => {
    const set = lib.buildGlyphSet(collection);
    expect(set.width).toBe(24);
    expect(set.height).toBe(24);
    expect(set.icons.base).toEqual({ body: '<path d="M0 0"/>' });
    expect(set.icons.wide).toEqual({ body: '<path d="M1 1"/>', width: 32 });
    // Hidden (deprecated) icons and aliases still render old ids.
    expect(set.icons.gone).toBeDefined();
    expect(set.icons.chained).toBeDefined();
    expect(set.icons.broken).toBeUndefined();
    expect(set.icons.loopA).toBeUndefined();
  });

  it("listedIconNames skips hidden icons and aliases", () => {
    expect(lib.listedIconNames(collection)).toEqual(["base", "offset", "wide"]);
  });
});

describe("extraIconNames (renderable but not pickable)", () => {
  const glyphs: GlyphSet = {
    width: 16,
    height: 16,
    icons: {
      acorn: { body: "<path/>" },
      "acorn-bold": { body: "<path/>" },
      "old-acorn": { body: "<path/>" },
      "old-acorn-bold": { body: "<path/>" },
      house: { body: "<path/>" },
      "home-alias": { body: "<path/>" },
    },
  };

  it("lists Phosphor glyphs not covered by any base name + weight bit", () => {
    expect(
      lib.extraIconNames(glyphs, [["ph", "acorn", "", "", 0b001001]]),
    ).toEqual(["home-alias", "house", "old-acorn", "old-acorn-bold"]);
  });

  it("lists other sets' glyphs not named in the index", () => {
    const fa = {
      ...glyphs,
      icons: {
        house: glyphs.icons.house,
        "home-alias": glyphs.icons["home-alias"],
      },
    };
    expect(lib.extraIconNames(fa, [["fa6-solid", "house", "", "", 0]])).toEqual(
      ["home-alias"],
    );
  });
});

describe("groupPhosphorWeights", () => {
  it("one entry per base with a weight bitmask in PHOSPHOR_WEIGHTS order", () => {
    const grouped = lib.groupPhosphorWeights([
      "acorn",
      "acorn-bold",
      "acorn-duotone",
      "acorn-fill",
      "acorn-light",
      "acorn-thin",
      "anchor",
      "anchor-bold",
    ]);
    expect([...grouped.entries()]).toEqual([
      ["acorn", 0b111111],
      ["anchor", 0b1001],
    ]);
  });

  it("a regular name that ends in a weight word is its own base", () => {
    const grouped = lib.groupPhosphorWeights([
      "traffic-light",
      "traffic-light-bold",
    ]);
    expect([...grouped.entries()]).toEqual([["traffic-light", 0b1001]]);
  });

  it("a weight variant whose regular form is missing becomes a base", () => {
    const grouped = lib.groupPhosphorWeights(["orphan-bold"]);
    expect([...grouped.entries()]).toEqual([["orphan-bold", 1]]);
  });
});

describe("codicons", () => {
  const css = [
    ".codicon[class*='codicon-'] { font: normal normal normal 16px/1 codicon; }",
    ".codicon-sync.codicon-modifier-spin,",
    ".codicon-modifier-disabled { opacity: 0.5; }",
    ".codicon-loading { animation-duration: 1s; }",
    '.codicon-rocket:before { content: "\\eb44" }',
    '.codicon-add:before { content: "\\ea60" }',
    '.codicon-modifier-spin:before { content: "x" }',
    '.codicon-spin:before { content: "x" }',
    '.codicon-x:before { content: "\\ea76" }',
  ].join("\n");

  it("parseCodiconNames reads :before rules and drops modifier classes", () => {
    expect(lib.parseCodiconNames(css)).toEqual(["add", "rocket", "x"]);
  });

  it("folds metadata tags and description words into the tags string", () => {
    const entries = lib.buildCodiconEntries(css, {
      rocket: {
        tags: ["Launch", "deploy"],
        category: "General",
        description: "Rocket icon, for launch or deploy.",
      },
    });
    expect(entries).toEqual([
      ["codicon", "add", "", "", 0],
      // "icon" and stopwords carry no search signal and are dropped.
      ["codicon", "rocket", "launch deploy rocket", "general", 0],
      ["codicon", "x", "", "", 0],
    ]);
  });
});

describe("foldTags", () => {
  it("lowercases, splits, strips punctuation, de-dupes and drops stopwords", () => {
    expect(
      lib.foldTags(["Money", "cash money"], "The money, and a bag!", undefined),
    ).toBe("money cash bag");
  });

  it("keeps symbol tokens such as c++ and +", () => {
    expect(lib.foldTags(["c++", "+", "*new*"])).toBe("c++ +");
  });
});

describe("buildPhosphorEntries", () => {
  it("joins Phosphor core tags/categories onto the grouped base names", () => {
    const collection: IconifyCollection = {
      width: 256,
      height: 256,
      icons: {
        acorn: { body: "<path/>" },
        "acorn-bold": { body: "<path/>" },
        old: { body: "<path/>", hidden: true },
      },
      aliases: { "nut-bold": { parent: "acorn-bold" } },
    };
    const entries = lib.buildPhosphorEntries(collection, [
      {
        name: "acorn",
        categories: ["finances", "nature"],
        tags: ["*new*", "savings", "Nut"],
      },
    ]);
    expect(entries).toEqual([
      ["ph", "acorn", "savings nut finances nature", "finances", 0b1001],
    ]);
  });
});

describe("buildFontAwesomeEntries", () => {
  it("uses the first Iconify category as the category and folds the rest", () => {
    const collection: IconifyCollection = {
      width: 512,
      height: 512,
      icons: {
        house: { body: "<path/>" },
        zebra: { body: "<path/>" },
      },
      aliases: { home: { parent: "house" } },
    };
    const entries = lib.buildFontAwesomeEntries("fa6-solid", collection, {
      categories: {
        Buildings: ["house"],
        "Maps & Travel": ["house"],
      },
    });
    expect(entries).toEqual([
      ["fa6-solid", "house", "buildings maps & travel", "buildings", 0],
      ["fa6-solid", "zebra", "", "", 0],
    ]);
  });
});

describe("generated assets from the pinned packages", () => {
  let built: { index: IconIndex; sets: Record<string, GlyphSet> };

  beforeAll(() => {
    built = lib.buildIconAssets();
  });

  it("has a set entry per icon set, in ICON_SET_IDS order", () => {
    expect(built.index.version).toBe(1);
    expect(built.index.sets.map((s) => s.id)).toEqual([...ICON_SET_IDS]);
    for (const s of built.index.sets) {
      expect(s.label).toBe(
        ICON_SET_LABELS[s.id as keyof typeof ICON_SET_LABELS],
      );
      expect(s.count).toBe(
        built.index.icons.filter((t) => t[0] === s.id).length,
      );
    }
  });

  it("has sane per-set counts", () => {
    const count = (id: string) =>
      built.index.sets.find((s) => s.id === id)?.count ?? 0;
    expect(count("codicon")).toBeGreaterThanOrEqual(600);
    expect(count("codicon")).toBeLessThan(800);
    expect(count("ph")).toBeGreaterThanOrEqual(1400);
    expect(count("ph")).toBeLessThan(2000);
    expect(count("fa6-solid")).toBeGreaterThan(1000);
    expect(count("fa6-regular")).toBeGreaterThan(100);
    expect(count("fa6-brands")).toBeGreaterThan(400);
  });

  it("finds the spec's search examples (SC-003)", () => {
    const rocket = built.index.icons.find(
      (t) => t[0] === "codicon" && t[1] === "rocket",
    );
    expect(rocket?.[2].split(" ")).toContain("launch");
    const money = built.index.icons.filter(
      (t) => t[0] === "ph" && t[2].split(" ").includes("money"),
    );
    expect(money.length).toBeGreaterThan(0);
  });

  it("every index entry is a valid id with a glyph (every Phosphor weight bit too)", () => {
    const missing: string[] = [];
    for (const [set, name, tags, category, mask] of built.index.icons) {
      const id = set === "codicon" ? name : `${set}:${name}`;
      expect(parseIconId(id)).toEqual({ set, name });
      expect(tags).toBe(tags.toLowerCase());
      expect(typeof category).toBe("string");
      if (set === "codicon") {
        expect(mask).toBe(0);
        continue;
      }
      const glyphs = built.sets[set].icons;
      if (set !== "ph") {
        expect(mask).toBe(0);
        if (!glyphs[name]) missing.push(id);
        continue;
      }
      expect(mask & 1).toBe(1);
      PHOSPHOR_WEIGHTS.forEach((w, bit) => {
        if (!(mask & (1 << bit))) return;
        const full = w === "regular" ? name : `${name}-${w}`;
        if (!glyphs[full]) missing.push(`ph:${full}`);
      });
    }
    expect(missing).toEqual([]);
  });

  it("index.extra lists exactly the renderable names the picker does not offer", () => {
    const extra = built.index.extra;
    expect(Object.keys(extra)).toEqual([...SVG_ICON_SET_IDS]);
    for (const set of SVG_ICON_SET_IDS) {
      const listed = new Set<string>();
      for (const [s, name, , , mask] of built.index.icons) {
        if (s !== set) continue;
        if (set !== "ph") {
          listed.add(name);
          continue;
        }
        PHOSPHOR_WEIGHTS.forEach((w, bit) => {
          if (mask & (1 << bit))
            listed.add(w === "regular" ? name : `${name}-${w}`);
        });
      }
      const glyphNames = Object.keys(built.sets[set].icons);
      // Every glyph is either pickable or extra, never both, never neither.
      for (const name of extra[set]) {
        expect(listed.has(name)).toBe(false);
        expect(built.sets[set].icons[name]).toBeDefined();
      }
      expect(new Set([...listed, ...extra[set]])).toEqual(new Set(glyphNames));
    }
    // Iconify legacy names that FM010 used to flag although they render.
    expect(extra.ph.length).toBeGreaterThan(0);
  });

  it("glyph bodies use currentColor and carry no script", () => {
    for (const set of SVG_ICON_SET_IDS) {
      const glyphs = built.sets[set];
      expect(glyphs.width).toBeGreaterThan(0);
      expect(glyphs.height).toBeGreaterThan(0);
      for (const g of Object.values(glyphs.icons)) {
        expect(g.body).not.toMatch(/<script|on[a-z]+=/i);
        expect(g.body).not.toMatch(/fill="#|stroke="#/i);
      }
    }
  });

  it("writeIconAssets writes compact index and set files", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "icon-assets-"));
    try {
      lib.writeIconAssets(dir);
      const indexText = fs.readFileSync(
        path.join(dir, ICON_INDEX_FILE),
        "utf8",
      );
      expect(indexText).not.toContain("\n");
      const index: IconIndex = JSON.parse(indexText);
      expect(index.icons.length).toBe(built.index.icons.length);
      expect(index.extra).toEqual(built.index.extra);
      for (const s of SVG_ICON_SET_IDS) {
        const parsed: GlyphSet = JSON.parse(
          fs.readFileSync(path.join(dir, iconSetFileName(s)), "utf8"),
        );
        expect(Object.keys(parsed.icons).length).toBeGreaterThan(0);
      }
      const notice = fs.readFileSync(path.join(dir, "NOTICE.txt"), "utf8");
      expect(notice).toContain("Font Awesome Free");
      expect(notice).toContain("CC BY 4.0");
      expect(notice).toContain("Phosphor");
      expect(notice).toContain("MIT");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
