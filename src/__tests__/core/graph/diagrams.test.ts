/** @jest-environment node */
/**
 * Spec 166: diagram checks shared by the MCP server and the LM tools. The
 * real Mermaid parser is a separate bundle (core/graph/mermaidParse.test.ts);
 * here a fake stands in for it.
 */
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "@jest/globals";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  checkDiagram,
  checkExcalidraw,
  checkMermaid,
  drawingSvg,
  mermaidFenceIssues,
  summarizeDrawing,
  type MermaidParser,
} from "../../../core/graph/diagrams";
import {
  findDiagramIssues,
  getDiagram,
} from "../../../core/graph/queries/diagrams";
import {
  DIAGRAM_GRAPH,
  DIAGRAM_NOTES,
  LOGIN_SCENE,
} from "../../fixtures/diagramWorkspace";

/** Fails any chart containing "BROKEN" the way mermaid's jison parser does. */
const fakeParser: MermaidParser = {
  async parse(source) {
    if (source.startsWith("flowchrt")) {
      throw new Error(
        `No diagram type detected matching given configuration for text: ${source}`,
      );
    }
    const lines = source.split("\n");
    const bad = lines.findIndex((l) => l.includes("BROKEN"));
    if (bad >= 0) {
      throw new Error(
        `Parse error on line ${bad + 1}:\n${lines[bad]}\n---^\nExpecting 'SEMI', got 'EOF'`,
      );
    }
    if (source.includes("LEXER")) {
      throw new Error(
        "Parsing failed: Lexer error on line 2, column 7: unexpected character: ->x<- at offset: 10",
      );
    }
    return { diagramType: "flowchart-v2" };
  },
};

describe("checkMermaid", () => {
  it("reports a valid chart with its type", async () => {
    expect(await checkMermaid("flowchart TD\n A-->B", fakeParser)).toEqual({
      kind: "mermaid",
      valid: true,
      diagramType: "flowchart-v2",
      issues: [],
    });
  });

  it("reports a jison parse error with its chart line and a short message", async () => {
    const r = await checkMermaid("flowchart TD\n A-->B\n BROKEN", fakeParser);
    expect(r.valid).toBe(false);
    expect(r.issues).toEqual([
      {
        line: 3,
        rule: "mermaid-parse",
        message:
          "Parse error on line 3:\n BROKEN\n---^\nExpecting 'SEMI', got 'EOF'",
      },
    ]);
  });

  it("reads the line from a Langium lexer error", async () => {
    const r = await checkMermaid("pie\n LEXER", fakeParser);
    expect(r.issues[0]).toMatchObject({ line: 2, rule: "mermaid-parse" });
  });

  it("names an unknown diagram type", async () => {
    const r = await checkMermaid("flowchrt TD\n A-->B", fakeParser);
    expect(r.issues[0]).toMatchObject({
      line: 1,
      rule: "mermaid-unknown-type",
    });
    expect(r.issues[0].message).toMatch(/No diagram type detected/);
  });
});

const scene = (elements: unknown[], files?: Record<string, unknown>) =>
  JSON.stringify({ type: "excalidraw", elements, ...(files ? { files } : {}) });

describe("checkExcalidraw", () => {
  it("accepts a scene whose bindings and files all resolve", () => {
    const r = checkExcalidraw(
      scene(
        [
          { id: "a", type: "rectangle" },
          { id: "t", type: "text", containerId: "a" },
          {
            id: "arr",
            type: "arrow",
            startBinding: { elementId: "a" },
            endBinding: null,
          },
          { id: "img", type: "image", fileId: "f1" },
        ],
        { f1: { id: "f1" } },
      ),
    );
    expect(r).toEqual({
      kind: "excalidraw",
      valid: true,
      diagramType: null,
      issues: [],
    });
  });

  it("reports invalid JSON with its line", () => {
    const r = checkExcalidraw('{\n  "elements": [\n    {,\n  ]\n}');
    expect(r.valid).toBe(false);
    expect(r.issues[0]).toMatchObject({ rule: "excalidraw-json", line: 3 });
  });

  it("reports missing or non-array elements", () => {
    expect(checkExcalidraw("{}").issues[0].rule).toBe("excalidraw-elements");
    expect(checkExcalidraw('{"elements": 3}').issues[0].rule).toBe(
      "excalidraw-elements",
    );
    expect(checkExcalidraw("[]").issues[0].rule).toBe("excalidraw-elements");
  });

  it("reports an arrow bound to a missing or deleted element", () => {
    const r = checkExcalidraw(
      scene([
        { id: "gone", type: "rectangle", isDeleted: true },
        {
          id: "arr",
          type: "arrow",
          startBinding: { elementId: "gone" },
          endBinding: { elementId: "nowhere" },
        },
      ]),
    );
    expect(r.issues.map((i) => i.rule)).toEqual([
      "excalidraw-binding",
      "excalidraw-binding",
    ]);
    expect(r.issues[1].message).toMatch(/arr.*nowhere/);
  });

  it("reports text inside a missing container and an image without its file", () => {
    const r = checkExcalidraw(
      scene([
        { id: "t", type: "text", containerId: "box" },
        { id: "img", type: "image", fileId: "f9" },
      ]),
    );
    expect(r.issues.map((i) => i.rule)).toEqual([
      "excalidraw-container",
      "excalidraw-image-file",
    ]);
    expect(r.issues.every((i) => i.line === null)).toBe(true);
  });

  it("ignores problems on deleted elements", () => {
    const r = checkExcalidraw(
      scene([{ id: "t", type: "text", containerId: "x", isDeleted: true }]),
    );
    expect(r.valid).toBe(true);
  });
});

describe("checkDiagram", () => {
  it("dispatches on kind and rejects an unknown one", async () => {
    expect((await checkDiagram("excalidraw", "{}", fakeParser)).kind).toBe(
      "excalidraw",
    );
    expect((await checkDiagram("mermaid", "pie", fakeParser)).kind).toBe(
      "mermaid",
    );
    await expect(checkDiagram("bpmn", "<x/>", fakeParser)).rejects.toThrow(
      /mermaid.*excalidraw/,
    );
  });
});

describe("mermaidFenceIssues", () => {
  const doc = [
    "---", // 1
    "title: Plan", // 2
    "tags: [a]", // 3
    "owner: me", // 4
    "---", // 5
    "", // 6
    "```mermaid", // 7
    "flowchart TD", // 8
    "  A-->B", // 9
    "```", // 10
    "", // 11
    "```mermaid", // 12
    "flowchart TD", // 13
    "  BROKEN", // 14
    "```", // 15
    "```js", // 16
    "BROKEN", // 17
    "```", // 18
  ].join("\n");

  it("reports each broken mermaid fence at its 1-based file line, skipping other fences", async () => {
    expect(await mermaidFenceIssues(doc, fakeParser)).toEqual([
      {
        line: 14,
        fenceLine: 12,
        rule: "mermaid-parse",
        message: expect.stringMatching(/^Parse error on line 2/),
      },
    ]);
  });

  it("clamps an end-of-input error to the fence's last body line", async () => {
    const eof: MermaidParser = {
      async parse() {
        throw new Error(
          "Parse error on line 9:\n...\nExpecting 'X', got 'EOF'",
        );
      },
    };
    const r = await mermaidFenceIssues("```mermaid\na\nb\n```", eof);
    expect(r[0]).toMatchObject({ line: 3, fenceLine: 1 });
  });
});

// ── Spec 166 US2: workspace-wide diagram issues ────────────────────────────

describe("findDiagramIssues", () => {
  let root: string;
  let calls: number;
  const counting: MermaidParser = {
    async parse(source) {
      calls++;
      return fakeParser.parse(source.replace(/B-->$/m, "BROKEN"));
    },
  };

  beforeEach(() => {
    calls = 0;
    root = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "flow-diag-")),
    );
    for (const [rel, body] of Object.entries(DIAGRAM_NOTES)) {
      fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      fs.writeFileSync(path.join(root, rel), body);
    }
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it("reports fence and linked-file problems at file lines, sorted by path and line", async () => {
    const r = await findDiagramIssues(DIAGRAM_GRAPH(root), root, counting);
    expect(r.total).toBe(3);
    expect(r.results).toEqual([
      {
        path: "diagrams/flow.excalidraw",
        line: 1,
        diagram: "excalidraw",
        source: "file",
        rule: "excalidraw-json",
        message: expect.stringMatching(/^Not valid JSON/),
        linkedFrom: [{ path: "plan.md", line: 19 }],
      },
      {
        path: "plan.md",
        line: 16,
        diagram: "mermaid",
        source: "fence",
        rule: "mermaid-parse",
        message: expect.stringMatching(/^Parse error on line 3/),
      },
      {
        path: "plan.md",
        line: 22,
        diagram: "excalidraw",
        source: "fence",
        rule: "excalidraw-container",
        message: expect.stringMatching(/missing container gone/),
      },
    ]);
  });

  it("skips links that leave the workspace and links to missing files", async () => {
    const graph = DIAGRAM_GRAPH(root);
    graph.documents["boxes.md"].outgoing.push({
      to: null,
      target: "nope.excalidraw",
      rawTarget: "nope.excalidraw",
      text: "",
      line: 1,
    });
    const r = await findDiagramIssues(graph, root, counting);
    expect(r.results.map((x) => x.path)).not.toContain("nope.excalidraw");
    expect(JSON.stringify(r)).not.toMatch(/outside\.excalidraw/);
  });

  it("limits the rows but counts them all", async () => {
    const r = await findDiagramIssues(DIAGRAM_GRAPH(root), root, counting, 1);
    expect(r.results).toHaveLength(1);
    expect(r.total).toBe(3);
  });

  it("re-reads only files that changed", async () => {
    const graph = DIAGRAM_GRAPH(root);
    await findDiagramIssues(graph, root, counting);
    const first = calls;
    expect(first).toBe(2);
    await findDiagramIssues(graph, root, counting);
    expect(calls).toBe(first);
    const plan = path.join(root, "plan.md");
    fs.writeFileSync(
      plan,
      DIAGRAM_NOTES["plan.md"].replace("  B-->", "  B-->C"),
    );
    const later = new Date(Date.now() + 5000);
    fs.utimesSync(plan, later, later);
    const r = await findDiagramIssues(graph, root, counting);
    expect(calls).toBe(first + 2);
    expect(r.results.some((x) => x.diagram === "mermaid")).toBe(false);
  });
});

// ── Spec 166 US4: reading a drawing ───────────────────────────────────────

describe("summarizeDrawing", () => {
  it("lists shapes with labels, connections and free text, skipping deleted elements", () => {
    expect(summarizeDrawing(LOGIN_SCENE(false))).toEqual({
      shapes: [
        { id: "login", type: "rectangle", label: "Login" },
        { id: "dash", type: "rectangle", label: "Dashboard" },
      ],
      connections: [{ from: "Login", to: "Dashboard", label: "on success" }],
      text: ["Draft"],
      counts: { elements: 7, shapes: 2, arrows: 1, text: 1, images: 0 },
    });
  });

  it("uses the id for an unlabelled shape and null for an unbound end", () => {
    const r = summarizeDrawing(
      JSON.stringify({
        elements: [
          { id: "box", type: "ellipse" },
          { id: "a", type: "arrow", startBinding: { elementId: "box" } },
        ],
      }),
    );
    expect(r.connections).toEqual([{ from: "box", to: null, label: "" }]);
  });

  it("throws on a drawing that is not valid", () => {
    expect(() => summarizeDrawing("{")).toThrow(/Not valid JSON/);
  });
});

describe("drawingSvg", () => {
  it("prefers the saved preview, else draws the fallback", () => {
    expect(drawingSvg(LOGIN_SCENE(true)).source).toBe("preview");
    const fallback = drawingSvg(LOGIN_SCENE(false));
    expect(fallback.source).toBe("fallback");
    expect(fallback.svg).toMatch(/^<svg/);
  });

  it("throws when nothing is drawable", () => {
    expect(() => drawingSvg('{"elements":[]}')).toThrow(/nothing to draw/);
  });
});

describe("getDiagram", () => {
  let root: string;
  beforeAll(() => {
    root = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "flow-diag-")),
    );
    for (const [rel, body] of Object.entries(DIAGRAM_NOTES)) {
      fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      fs.writeFileSync(path.join(root, rel), body);
    }
  });
  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

  it("reads a .excalidraw file and the nth drawing fence of a doc", async () => {
    expect(
      await getDiagram(root, { path: "diagrams/raw.excalidraw" }),
    ).toMatchObject({
      path: "diagrams/raw.excalidraw",
      index: null,
    });
    expect(
      await getDiagram(root, { path: "boxes.md", index: 2 }),
    ).toMatchObject({
      path: "boxes.md",
      index: 2,
      connections: [{ from: "Login", to: "Dashboard", label: "on success" }],
    });
  });

  it("refuses paths outside the workspace, other file types and missing fences", async () => {
    await expect(getDiagram(root, { path: "../x.excalidraw" })).rejects.toThrow(
      /outside the workspace/,
    );
    await expect(getDiagram(root, { path: "notes.txt" })).rejects.toThrow(
      /only registered diagram files/,
    );
    await expect(
      getDiagram(root, { path: "boxes.md", index: 3 }),
    ).rejects.toThrow(/has 2 excalidraw/);
    await expect(
      getDiagram(root, { path: "plan.md", format: "png" }),
    ).rejects.toThrow(/summary.*svg/);
  });
});
