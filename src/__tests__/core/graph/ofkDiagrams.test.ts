/** @jest-environment node */
/**
 * Spec 168 US2: OFK checks, fence issues, summaries and SVG for agents, over
 * the real engine bundle (built like the release build).
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { buildSideBundles, SIDE_BUNDLES_DIR } from "../../helpers/sideBundles";
import { loadOfkEngine, type OfkEngine } from "../../../core/graph/ofkEngine";
import { checkDiagram, DIAGRAM_KINDS } from "../../../core/graph/diagrams";
import {
  checkOfk,
  ofkFenceIssues,
  ofkSvg,
  summarizeOfk,
} from "../../../core/graph/ofkDiagrams";
import {
  findDiagramIssues,
  getDiagram,
} from "../../../core/graph/queries/diagrams";
import {
  BAD_FLOW,
  GOOD_FLOW,
  OFK_GRAPH,
  OFK_NOTES,
} from "../../fixtures/ofkWorkspace";
import { SYNTAX_FEATURES } from "../../../services/markdownSyntax/syntaxRegistry";

const FIXTURES = path.join(__dirname, "..", "..", "fixtures", "ofk");
const fixture = (n: string) => fs.readFileSync(path.join(FIXTURES, n), "utf8");
const noParser = {
  parse: async () => ({ diagramType: "x" }),
};

let engine: OfkEngine;
let root: string;

beforeAll(() => {
  buildSideBundles();
  engine = loadOfkEngine(SIDE_BUNDLES_DIR);
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ofk-q-")));
  for (const [rel, text] of Object.entries(OFK_NOTES)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text);
  }
  fs.writeFileSync(path.join(root, "good.ofk"), fixture("c4.ofk"));
}, 120000);
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

describe("checkOfk", () => {
  it("accepts a valid diagram and names family and views", async () => {
    const r = await checkOfk(GOOD_FLOW, engine);
    expect(r).toMatchObject({
      kind: "ofk",
      valid: true,
      diagramType: "flowchart",
      views: [],
      issues: [],
    });
    const c4 = await checkOfk(fixture("c4.ofk"), engine);
    expect(c4.valid).toBe(true);
    expect(c4.views).toHaveLength(2);
  });

  it("reports an error with its line, code and hint", async () => {
    const r = await checkOfk(BAD_FLOW, engine);
    expect(r.valid).toBe(false);
    expect(r.issues[0]).toMatchObject({
      line: 4,
      rule: "ofk",
      code: "W101",
    });
    expect(r.issues[0].hint).toEqual(expect.any(String));
  });

  it("is dispatched by checkDiagram, which lists ofk as a kind", async () => {
    expect(DIAGRAM_KINDS).toContain("ofk");
    const r = await checkDiagram("ofk", BAD_FLOW, noParser, engine);
    expect(r.kind).toBe("ofk");
    await expect(checkDiagram("ofk", GOOD_FLOW, noParser)).rejects.toThrow(
      /not available/,
    );
    await expect(
      checkDiagram("ofk", GOOD_FLOW, noParser, loadOfkEngine("/nonexistent")),
    ).rejects.toThrow(/not available/);
  });

  it("finds no issues in the flow-markdown skill's ofk example", async () => {
    const example = SYNTAX_FEATURES.find((f) => f.id === "ofk")?.example ?? "";
    const source = example.split("\n").slice(1, -1).join("\n");
    const r = await checkOfk(source, engine);
    expect(r).toMatchObject({
      valid: true,
      diagramType: "architecture",
      issues: [],
    });
  });
});

describe("ofkFenceIssues", () => {
  it("places errors at real file lines and skips valid fences", async () => {
    const issues = await ofkFenceIssues(OFK_NOTES["arch.md"], engine);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({
      line: 13,
      fenceLine: 9,
      rule: "ofk",
      code: "W101",
    });
  });
});

describe("summarizeOfk and ofkSvg", () => {
  it("lists views, elements and relations", async () => {
    const s = await summarizeOfk(GOOD_FLOW, engine);
    expect(s.views).toEqual([]);
    expect(s.elements.map((e) => e.label)).toEqual(["A", "B"]);
    expect(s.elements[0].kind).toEqual(expect.any(String));
    expect(s.relations).toEqual(["A → B (go)"]);
  });

  it("summarises the chosen view of a multi-view diagram", async () => {
    const source = fixture("c4.ofk");
    const first = await summarizeOfk(source, engine);
    const second = await summarizeOfk(source, engine, first.views[1]);
    expect(second.view).toBe(first.views[1]);
    expect(second.relations).not.toEqual(first.relations);
  });

  it("renders an SVG of a view", async () => {
    const r = await ofkSvg(fixture("c4.ofk"), engine, null);
    expect(r.svg).toMatch(/^<svg/);
    expect(r.view).toEqual(expect.any(String));
  });

  it("throws on text with nothing to draw", async () => {
    await expect(
      summarizeOfk("%% ofk 1\nflowchart right\n", engine),
    ).rejects.toThrow(/nothing to draw/i);
  });
});

describe("findDiagramIssues with OFK", () => {
  it("covers fences and linked .ofk files, not unlinked or outside ones", async () => {
    const r = await findDiagramIssues(
      OFK_GRAPH(root),
      root,
      noParser,
      undefined,
      engine,
    );
    expect(
      r.results.map((i) => [i.path, i.diagram, i.source, i.rule, i.line]),
    ).toEqual([
      ["arch.md", "ofk", "fence", "ofk", 13],
      ["diagrams/model.ofk", "ofk", "file", "ofk", 4],
    ]);
    expect(r.results[0].code).toBe("W101");
    expect(r.results[1].linkedFrom).toEqual([{ path: "arch.md", line: 16 }]);
    expect(r.total).toBe(2);
  });

  it("skips OFK when no engine is given", async () => {
    const r = await findDiagramIssues(OFK_GRAPH(root), root, noParser);
    expect(r.total).toBe(0);
  });
});

describe("getDiagram with OFK", () => {
  it("summarises an ofk fence by kind and index, defaulting to its view", async () => {
    const r = (await getDiagram(
      root,
      { path: "arch.md", kind: "ofk", index: 1 },
      engine,
    )) as { relations: string[]; index: number };
    expect(r.index).toBe(1);
    expect(r.relations).toEqual(["A → B (go)"]);
  });

  it("reads a .ofk file, as summary or svg, with a view", async () => {
    const s = (await getDiagram(root, { path: "good.ofk" }, engine)) as {
      views: string[];
    };
    expect(s.views).toHaveLength(2);
    const svg = (await getDiagram(
      root,
      { path: "good.ofk", format: "svg", view: s.views[1] },
      engine,
    )) as { svg: string; view: string };
    expect(svg.svg).toMatch(/^<svg/);
    expect(svg.view).toBe(s.views[1]);
  });

  it("refuses paths outside the workspace and missing blocks", async () => {
    await expect(
      getDiagram(root, { path: "../x.ofk" }, engine),
    ).rejects.toThrow(/outside the workspace/);
    await expect(
      getDiagram(root, { path: "arch.md", kind: "ofk", index: 5 }, engine),
    ).rejects.toThrow(/2 ofk block/);
  });
});
