/** @jest-environment node */
/** Spec 168 FR-022: OFK scene → Excalidraw JSON mapper. */
import * as fs from "fs";
import * as path from "path";
import {
  ofkSceneToExcalidraw,
  type OfkSceneInput,
  type OfkSceneNode,
} from "../../shared/ofkToExcalidraw";

const node = (
  id: string,
  kind: string,
  x: number,
  y: number,
  parentId: string | null = null,
  extra: Partial<OfkSceneNode> = {},
): OfkSceneNode => ({
  id,
  kind,
  parentId,
  transform: { translation: { x, y } },
  size: { width: 100, height: 60 },
  content: { label: id.toUpperCase() },
  ...extra,
});

const ICON =
  "data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%2F%3E";
const SVG =
  `<svg><defs><symbol id="ic1" viewBox="0 0 1 1"><image href="${ICON}"/></symbol></defs>` +
  `<g data-connector-id="e1"><path d="M110 80 L200 80 L200 120" fill="none"/></g>` +
  `<g data-node-id="a" transform="matrix(1 0 0 1 60 40)"><rect x="0" y="0" width="100" height="60" fill="#dbeafe" stroke="#60a5fa"/>` +
  `<use href="#ic1" x="10" y="5" width="30" height="30"/></g></svg>`;

const scene: OfkSceneInput = {
  pageId: "p1",
  document: {
    pages: [
      {
        id: "p0",
        nodes: [node("other", "process", 0, 0)],
        connectors: [],
      },
      {
        id: "p1",
        nodes: [
          node("fr", "frame", 50, 30),
          node("a", "architecture", 10, 10, "fr", {
            content: { label: "A", icon: "x/y" },
          }),
          node("b", "process", 150, 90, "fr", {
            content: { label: "B", subLabel: "sub", shape: "diamond" },
          }),
          node("g", "group", 0, 200),
          node("c", "process", 5, 5, "g"),
        ],
        connectors: [
          {
            id: "e1",
            source: { nodeId: "a" },
            target: { nodeId: "b" },
            labels: [{ text: "calls" }],
            appearance: { markerEnd: "arrow" },
          },
        ],
      },
    ],
  },
};

type El = Record<string, any>;
const parse = (_s: string, svg?: string) =>
  JSON.parse(ofkSceneToExcalidraw(scene, { svg })) as {
    elements: El[];
    files: Record<string, El>;
    appState: El;
  };

describe("ofkSceneToExcalidraw", () => {
  it("maps only the chosen view, with absolute positions", () => {
    const { elements } = parse("");
    expect(elements.find((e) => e.id === "ofk-other")).toBeUndefined();
    const a = elements.find((e) => e.id === "ofk-a")!;
    expect([a.x, a.y]).toEqual([60, 40]);
    const c = elements.find((e) => e.id === "ofk-c")!;
    expect([c.x, c.y]).toEqual([5, 205]);
  });

  it("uses fontFamily 6 and roughness 0", () => {
    const { elements, appState } = parse("");
    expect(elements.every((e) => e.roughness === 0)).toBe(true);
    expect(
      elements
        .filter((e) => e.type === "text")
        .every((e) => e.fontFamily === 6),
    ).toBe(true);
    expect(appState.currentItemFontFamily).toBe(6);
  });

  it("maps shape kinds and groups", () => {
    const { elements } = parse("");
    expect(elements.find((e) => e.id === "ofk-b")!.type).toBe("diamond");
    expect(elements.find((e) => e.id === "ofk-a")!.type).toBe("rectangle");
    expect(elements.find((e) => e.id === "ofk-c")!.groupIds).toEqual([
      "ofk-group-g",
    ]);
    expect(elements.find((e) => e.id === "ofk-a")!.groupIds).toEqual([]);
  });

  it("binds labels as text in their containers", () => {
    const { elements } = parse("");
    const t = elements.find((e) => e.id === "ofk-text-b")!;
    expect(t.containerId).toBe("ofk-b");
    expect(t.text).toBe("B\nsub");
    const box = elements.find((e) => e.id === "ofk-b")!;
    expect(box.boundElements).toContainEqual({ type: "text", id: t.id });
  });

  it("creates arrows with bindings, routes and labels", () => {
    const { elements } = parse("", SVG);
    const arrow = elements.find((e) => e.type === "arrow")!;
    expect(arrow.startBinding.elementId).toBe("ofk-a");
    expect(arrow.endBinding.elementId).toBe("ofk-b");
    expect(arrow.endArrowhead).toBe("arrow");
    expect(arrow.startArrowhead).toBeNull();
    expect(arrow.points).toEqual([
      [0, 0],
      [90, 0],
      [90, 40],
    ]);
    const label = elements.find((e) => e.id === "ofk-edge-text-e1")!;
    expect(label.containerId).toBe(arrow.id);
    expect(label.text).toBe("calls");
    const b = elements.find((e) => e.id === "ofk-b")!;
    expect(b.boundElements).toContainEqual({ type: "arrow", id: arrow.id });
  });

  it("falls back to straight arrows between centres without an svg", () => {
    const { elements } = parse("");
    const arrow = elements.find((e) => e.type === "arrow")!;
    expect(arrow.points).toHaveLength(2);
  });

  it("adds icons as image elements with data-url files and node colours", () => {
    const { elements, files } = parse("", SVG);
    const img = elements.find((e) => e.type === "image")!;
    expect(img.id).toBe("ofk-icon-a");
    expect([img.x, img.y]).toEqual([70, 45]);
    expect(files[img.fileId].dataURL).toMatch(/^data:image\/svg\+xml;base64,/);
    const svgText = Buffer.from(
      files[img.fileId].dataURL.split(",")[1],
      "base64",
    ).toString("utf8");
    expect(svgText).toContain("<svg");
    const a = elements.find((e) => e.id === "ofk-a")!;
    expect(a.backgroundColor).toBe("#dbeafe");
    expect(a.strokeColor).toBe("#60a5fa");
  });

  const dist = path.join(__dirname, "..", "..", "..", "dist", "side-bundles");
  const engineBuilt = fs.existsSync(path.join(dist, "ofk-engine.js"));
  (engineBuilt ? it : it.skip)(
    "maps a real compiled fixture",
    async () => {
      const { loadOfkEngine } = await import("../../core/graph/ofkEngine");
      const engine = loadOfkEngine(dist);
      const source = fs.readFileSync(
        path.join(__dirname, "..", "fixtures", "ofk", "flowchart.ofk"),
        "utf8",
      );
      const real = await engine.scene(source, null);
      const rendered = await engine.render(source);
      const json = JSON.parse(
        ofkSceneToExcalidraw(
          { document: real!.document as never, pageId: real!.pageId },
          { svg: rendered.svg },
        ),
      ) as { elements: El[]; files: Record<string, unknown> };
      expect(
        json.elements.filter((e) => e.type === "arrow").length,
      ).toBeGreaterThan(0);
      expect(json.elements.some((e) => e.type === "image")).toBe(true);
      expect(Object.keys(json.files).length).toBeGreaterThan(0);
    },
    60000,
  );
});
