/** @jest-environment node */
/**
 * Spec 168 / ADR 0020: the OpenFlowKit engine side bundle
 * (dist/side-bundles/ofk-engine.js) through `loadOfkEngine`, built the way the
 * release build builds it. Also the contract test for the pinned package.
 */
import * as fs from "fs";
import http from "http";
import https from "https";
import * as os from "os";
import * as path from "path";
import { buildSideBundles, SIDE_BUNDLES_DIR } from "../../helpers/sideBundles";
import {
  loadOfkEngine,
  OFK_UNAVAILABLE,
  type OfkEngine,
} from "../../../core/graph/ofkEngine";

// The WASM engine's first render can exceed the 10 s default under load.
jest.setTimeout(30_000);

const FIXTURES = path.join(__dirname, "..", "..", "fixtures", "ofk");
const fixture = (name: string): string =>
  fs.readFileSync(path.join(FIXTURES, name), "utf8");

let engine: OfkEngine;
let networkCalls = 0;
const realFetch = globalThis.fetch;

beforeAll(() => {
  buildSideBundles();
  engine = loadOfkEngine(SIDE_BUNDLES_DIR);
  // The engine must never touch the network (spec 168, R1).
  const refuse = (): never => {
    networkCalls++;
    throw new Error("network is off in this test");
  };
  globalThis.fetch = refuse as unknown as typeof fetch;
  jest.spyOn(http, "request").mockImplementation(refuse);
  jest.spyOn(http, "get").mockImplementation(refuse);
  jest.spyOn(https, "request").mockImplementation(refuse);
  jest.spyOn(https, "get").mockImplementation(refuse);
}, 120000);

afterAll(() => {
  globalThis.fetch = realFetch;
  jest.restoreAllMocks();
});

describe("loadOfkEngine", () => {
  it("renders a flowchart", async () => {
    const r = await engine.render(fixture("flowchart.ofk"));
    expect(r.svg).toMatch(/^<svg[\s>]/);
    expect(r.family).toBe("flowchart");
    expect(r.views).toEqual([]);
    expect(r.view).toBeNull();
    expect(r.problems).toEqual([]);
    expect(r.unavailable).toBeUndefined();
  });

  it("renders an AWS-icon architecture with inline icon art", async () => {
    const r = await engine.render(fixture("aws.ofk"));
    expect(r.family).toBe("architecture");
    expect(r.views).toEqual(["Services: Shop"]);
    expect(r.view).toBe("Services: Shop");
    expect(r.svg).toContain("<symbol");
  });

  it("renders a two-view C4 and picks the requested view", async () => {
    const source = fixture("c4.ofk");
    const first = await engine.render(source);
    expect(first.views).toHaveLength(2);
    expect(first.view).toBe(first.views[0]);
    const second = await engine.render(source, { view: first.views[1] });
    expect(second.view).toBe(first.views[1]);
    expect(second.svg).not.toBe(first.svg);
    const fallback = await engine.render(source, { view: "No such view" });
    expect(fallback.view).toBe(first.views[0]);
  });

  it("themes differ, and a repeated render is served from the cache", async () => {
    const source = fixture("flowchart.ofk");
    const light = await engine.render(source, { theme: "light" });
    const dark = await engine.render(source, { theme: "dark" });
    expect(dark.svg).not.toBe(light.svg);
    expect(await engine.render(source, { theme: "light" })).toBe(light);
  });

  it("reports a broken line with line, code and hint", async () => {
    const source = "flowchart right\n  A -> B\n  A -> C ->\n";
    const check = await engine.check(source);
    const dropped = check.problems.find((p) => p.severity === "error");
    expect(dropped).toMatchObject({
      line: 3,
      code: expect.stringMatching(/^W1/),
    });
    expect(dropped?.hint).toBeTruthy();
    const render = await engine.render(source);
    expect(render.svg).toContain("<svg");
    expect(render.problems.some((p) => p.line === 3)).toBe(true);
  });

  it("converts Mermaid flowcharts and refuses gantt", async () => {
    const ok = await engine.convertMermaid("flowchart LR\n A[Start] --> B\n");
    expect(ok.ok).toBe(true);
    expect(ok.dsl).toContain("->");
    expect(ok.losses).toEqual([]);
    const gantt = await engine.convertMermaid(
      "gantt\n title x\n section a\n t1 :a1, 2024-01-01, 3d\n",
    );
    expect(gantt.ok).toBe(false);
    expect(gantt.message).toContain("gantt");
  });

  it("returns the scene of a view", async () => {
    const scene = await engine.scene(fixture("c4.ofk"), null);
    expect(scene?.document.pages.length).toBe(2);
    expect(scene?.pageId).toBe(scene?.document.pages[0].id);
    expect(await engine.scene("", null)).toBeNull();
  });

  it("round-trips text through the canvas document (spec 174 P4)", async () => {
    const source = "flowchart right\n  A -> B\n  B -> C\n";
    const doc = await engine.compileOfkToDocument(source);
    expect(doc).not.toBeNull();
    const back = await engine.serializeDocumentToOfk(doc!);
    expect(back?.text.replace(/\s+/g, " ").trim()).toBe(
      source.replace(/\s+/g, " ").trim(),
    );
    expect(back?.losses).toEqual([]);
    expect(await engine.compileOfkToDocument("")).toBeNull();
  });

  it("lists what text cannot say after a canvas edit", async () => {
    const doc = await engine.compileOfkToDocument(
      "flowchart right\n  A -> B\n",
    );
    type Scene = { kind: string; transform: { rotationRadians: number } };
    const edited = JSON.parse(JSON.stringify(doc)) as {
      pages: { nodes: Scene[] }[];
    };
    const node = edited.pages[0].nodes.find((n) => n.kind !== "frame");
    expect(node).toBeDefined();
    node!.transform.rotationRadians = 0.5;
    const back = await engine.serializeDocumentToOfk(
      edited as unknown as NonNullable<typeof doc>,
    );
    expect(back?.losses.length).toBeGreaterThan(0);
    expect(back?.losses[0]).toContain("rotation");
  });

  it("serves the grammar and a family section", async () => {
    const grammar = await engine.syntax();
    expect(grammar).toContain("OFK");
    expect(grammar?.length).toBeGreaterThan(10000);
    expect(await engine.syntax("architecture")).toContain("OFK");
  });

  it("never used the network", () => {
    expect(networkCalls).toBe(0);
  });

  it("answers `unavailable` when the bundle is missing", async () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "ofk-missing-"));
    const missing = loadOfkEngine(empty);
    const r = await missing.render("flowchart right\n A -> B\n");
    expect(r).toMatchObject({ svg: null, unavailable: OFK_UNAVAILABLE });
    expect((await missing.check("x")).unavailable).toBe(OFK_UNAVAILABLE);
    expect((await missing.convertMermaid("x")).ok).toBe(false);
    expect(await missing.scene("x")).toBeNull();
    expect(await missing.syntax()).toBeNull();
  });

  it("answers `unavailable` (no throw) when the bundle is corrupt", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ofk-corrupt-"));
    fs.writeFileSync(path.join(dir, "ofk-engine.js"), "this is ( not js");
    const bad = loadOfkEngine(dir);
    const r = await bad.render("flowchart right\n A -> B\n");
    expect(r.svg).toBeNull();
    expect(r.unavailable).toContain(OFK_UNAVAILABLE);
    expect((await bad.check("x")).unavailable).toContain(OFK_UNAVAILABLE);
    expect((await bad.convertMermaid("x")).ok).toBe(false);
    expect(await bad.scene("x")).toBeNull();
    expect(await bad.syntax()).toBeNull();
  });

  it("does not cache a render that threw, and keeps reads inside the data dir", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ofk-fake-"));
    fs.writeFileSync(path.join(dir, "secret.txt"), "top secret");
    fs.mkdirSync(path.join(dir, "ofk-data"));
    fs.writeFileSync(path.join(dir, "ofk-data", "ok.txt"), "fine");
    fs.writeFileSync(
      path.join(dir, "ofk-engine.js"),
      `let calls = 0;
       module.exports = {
         setDataReader(r) { globalThis.__ofkReader = r; },
         async check() { calls++; if (calls === 1) throw new Error("boom"); return { lint: {}, issues: [], views: 0, document: null }; },
         stableForPicture(d) { return d; },
       };`,
    );
    const fake = loadOfkEngine(dir);
    const first = await fake.render("x");
    expect(first.problems[0].message).toBe("boom");
    const second = await fake.render("x");
    expect(second.problems).toEqual([]);
    const reader = (
      globalThis as unknown as { __ofkReader: (r: string) => Promise<string> }
    ).__ofkReader;
    expect(await reader("ok.txt")).toBe("fine");
    expect(await reader("../secret.txt")).toBe("");
    expect(await reader(path.join(dir, "secret.txt"))).toBe("");
  });
});
