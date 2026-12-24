/** @jest-environment node */
/**
 * Spec 169: flow_search_icons. Ranking and paste forms over a fixture index,
 * the OFK mapping over the package's real icons.json, the sampled-validation
 * proof (SC-002) and the LM surface.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  ICON_CATALOGUE_UNAVAILABLE,
  iconSearchPaths,
  parseOfkIcons,
  rankMarkdownIcons,
  rankOfkIcons,
  resetIconSearchCache,
  searchIcons,
  parseMarkdownIconIndex,
  type MarkdownIconResult,
  type OfkIconResult,
} from "../../../core/graph/iconSearch";
import { loadOfkEngine } from "../../../core/graph/ofkEngine";
import { buildSideBundles, SIDE_BUNDLES_DIR } from "../../helpers/sideBundles";
import { captureLmTools, invokeLm } from "../../helpers/lmToolHarness";
import { writeIconAssets } from "../../../../scripts/lib/iconAssets";

const INDEX = {
  version: 1,
  icons: [
    ["codicon", "rocket", "launch deploy fast start", "general", 0],
    ["codicon", "account", "person people face user", "user", 0],
    ["codicon", "github", "", "", 0],
    ["fa6-brands", "github", "", "", 0],
    ["fa6-solid", "rocket", "maps vehicles", "maps", 0],
    ["ph", "rocket", "spaceship launch", "technology", 63],
    ["ph", "rocket-launch", "", "technology", 1],
    ["ph", "house", "home", "buildings", 3],
    ["codicon", "bad"],
    ["nope", "x", "", "", 0],
  ],
};

describe("rankMarkdownIcons", () => {
  const entries = parseMarkdownIconIndex(INDEX) ?? [];

  it("ranks exact, prefix, contains, then keywords; ties alphabetical", () => {
    const names = rankMarkdownIcons(entries, "rocket", null).map(
      (r) => `${r.set}:${r.name}`,
    );
    expect(names).toEqual([
      "codicon:rocket",
      "fa6-solid:rocket",
      "ph:rocket",
      "ph:rocket-launch",
    ]);
    expect(
      rankMarkdownIcons(entries, "launch", null).map(
        (r) => `${r.set}:${r.name}`,
      ),
    ).toEqual(["ph:rocket-launch", "codicon:rocket", "ph:rocket"]);
  });

  it("lists exact github matches first in both sets", () => {
    const r = rankMarkdownIcons(entries, "github", null);
    expect(r.map((x) => x.set)).toEqual(["codicon", "fa6-brands"]);
  });

  it("gives paste forms and Phosphor weights", () => {
    const [codicon] = rankMarkdownIcons(entries, "rocket", "codicon");
    expect(codicon).toMatchObject({
      panel: ":rocket:",
      frontmatter: "rocket",
    });
    const [ph] = rankMarkdownIcons(entries, "rocket", "ph");
    expect(ph).toMatchObject({
      panel: ":icon[ph:rocket]:",
      frontmatter: "ph:rocket",
      weights: ["regular", "thin", "light", "bold", "fill", "duotone"],
    });
    const house = rankMarkdownIcons(entries, "house", "ph")[0];
    expect(house.weights).toEqual(["regular", "thin"]);
    expect(rankMarkdownIcons(entries, "house", "ph")).toHaveLength(1);
  });

  it("finds an icon by keyword only, ranked below name matches", () => {
    const r = rankMarkdownIcons(entries, "person", null);
    expect(r.map((x) => x.name)).toEqual(["account"]);
  });
});

describe("searchIcons input and failure handling", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "icon-search-"));
  const idx = path.join(dir, "index.json");
  fs.writeFileSync(idx, JSON.stringify(INDEX));
  const paths = { markdownIndex: idx, ofkIcons: path.join(dir, "none.json") };
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
  beforeEach(resetIconSearchCache);

  it("rejects blank queries, bad targets and unknown sets", () => {
    expect(() => searchIcons({ query: "  ", target: "ofk" }, paths)).toThrow(
      /non-blank/,
    );
    expect(() => searchIcons({ query: "a", target: "x" }, paths)).toThrow(
      /target/,
    );
    expect(() =>
      searchIcons({ query: "a", target: "markdown", set: "aws" }, paths),
    ).toThrow(/Valid sets: codicon, ph, fa6-solid/);
    expect(() =>
      searchIcons({ query: "a", target: "ofk", set: "ph" }, paths),
    ).toThrow(/Valid sets: aws, azure/);
  });

  it("limits results (default 20, max 100) and explains an empty result", () => {
    const one = searchIcons(
      { query: "rocket", target: "markdown", limit: 1 },
      paths,
    );
    expect(one.results).toHaveLength(1);
    expect(one.total).toBe(4);
    const none = searchIcons(
      { query: "zzzz", target: "markdown", set: "ph" },
      paths,
    );
    expect(none.results).toEqual([]);
    expect(none.message).toMatch(/broader.*drop the set/);
  });

  it("reports a missing catalogue and caches the failure", () => {
    const run = () => searchIcons({ query: "a", target: "ofk" }, paths);
    expect(run).toThrow(ICON_CATALOGUE_UNAVAILABLE);
    fs.writeFileSync(paths.ofkIcons, "[]");
    expect(run).toThrow(ICON_CATALOGUE_UNAVAILABLE);
  });
});

describe("OFK icons", () => {
  const raw = JSON.parse(
    fs.readFileSync(
      path.join(
        __dirname,
        "../../../../node_modules/@openflowkit/openflowkit-mcp/data/icons.json",
      ),
      "utf8",
    ),
  );
  const entries = parseOfkIcons(raw) ?? [];

  it("maps providers to the grammar's set names", () => {
    expect(entries.length).toBeGreaterThan(7000);
    const aws = rankOfkIcons(entries, "lambda", "aws");
    expect(aws.length).toBeGreaterThan(0);
    expect(aws.every((r) => r.icon.startsWith("aws/"))).toBe(true);
    const dev = rankOfkIcons(entries, "react", "tech");
    expect(dev.length).toBeGreaterThan(0);
    expect(dev.every((r) => r.icon.startsWith("tech/"))).toBe(true);
    expect(dev[0].provider).toBe("developer");
    expect(
      rankOfkIcons(entries, "lambda", "azure").every(
        (r) => r.provider === "azure",
      ),
    ).toBe(true);
  });

  it("every sampled icon validates without W132 (SC-002)", async () => {
    buildSideBundles();
    const engine = loadOfkEngine(SIDE_BUNDLES_DIR);
    const sample: OfkIconResult[] = [];
    for (const [q, set] of [
      ["lambda", "aws"],
      ["storage", "azure"],
      ["pubsub", "gcp"],
      ["prometheus", "cncf"],
      ["react", "tech"],
      ["user", "tabler"],
    ] as const) {
      sample.push(...rankOfkIcons(entries, q, set).slice(0, 3));
    }
    expect(sample.length).toBeGreaterThanOrEqual(12);
    // Control: the engine does flag an unknown icon, so the loop below proves something.
    // (The engine reports W132 on flowchart nodes; architecture elements don't.)
    const flowchartWith = (icon: string): string =>
      `%% ofk 1\nflowchart right\n  A "A" [icon: ${icon}]\n  B "B"\n  A -> B\n`;
    const bogus = await engine.check(flowchartWith("aws/not-a-real-icon-xyz"));
    expect(bogus.problems.map((p) => p.code)).toContain("W132");
    for (const r of sample) {
      const check = await engine.check(flowchartWith(r.icon));
      expect({
        icon: r.icon,
        codes: check.problems.map((p) => p.code),
      }).toEqual({ icon: r.icon, codes: expect.not.arrayContaining(["W132"]) });
    }
  }, 120000);
});

describe("LM surface", () => {
  const distIcons = path.join(process.cwd(), "dist", "icons");

  beforeAll(() => {
    buildSideBundles();
    writeIconAssets(distIcons);
    resetIconSearchCache();
  }, 120000);

  it("LM returns paste forms for markdown and icon strings for ofk", async () => {
    const tools = captureLmTools();
    const md = await invokeLm(tools, "flow_search_icons", {
      query: "rocket",
      target: "markdown",
    });
    const mdResults = (md.json as { results: MarkdownIconResult[] }).results;
    expect(mdResults).toContainEqual(
      expect.objectContaining({
        set: "ph",
        name: "rocket",
        panel: ":icon[ph:rocket]:",
        frontmatter: "ph:rocket",
      }),
    );
    expect(mdResults).toContainEqual(
      expect.objectContaining({ set: "codicon", panel: ":rocket:" }),
    );
    const ofk = await invokeLm(tools, "flow_search_icons", {
      query: "lambda",
      target: "ofk",
    });
    const ofkResults = (ofk.json as { results: OfkIconResult[] }).results;
    expect(ofkResults.some((r) => r.icon.startsWith("aws/"))).toBe(true);
  });
});

describe("iconSearchPaths", () => {
  it("resolves the index and OFK data from dist", () => {
    expect(iconSearchPaths("/ext/dist")).toEqual({
      markdownIndex: path.join("/ext/dist", "icons", "index.json"),
      ofkIcons: path.join(
        "/ext/dist",
        "side-bundles",
        "ofk-data",
        "icons.json",
      ),
    });
  });
});
