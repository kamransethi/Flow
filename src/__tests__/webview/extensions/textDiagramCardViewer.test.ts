/**
 * Spec 170: a Mermaid/OFK card with a rendered SVG opens the diagram viewer
 * on double-click; an empty card, or one without `openViewer`, opens the
 * split editor. `diagramIndex` names the tab ("Mermaid 2").
 */
import {
  createTextDiagramCard,
  diagramIndex,
  type TextDiagramCardConfig,
} from "../../../webview/extensions/textDiagramCard";

type Svg = { svg: string };

function makeCard(overrides: Partial<TextDiagramCardConfig<string, Svg>> = {}) {
  const config: TextDiagramCardConfig<string, Svg> = {
    type: "mermaid",
    label: "Mermaid diagram",
    classPrefix: "mermaid",
    sourceLabel: "Mermaid source",
    loadingLabel: "Rendering",
    copyLabel: "Copy SVG",
    emptyDiagram: { title: "Empty diagram" },
    render: async () => ({ kind: "svg", svg: "<svg viewBox='0 0 1 1'></svg>" }),
    mountSvg: (target, result) => {
      target.textContent = result.svg;
    },
    errorOptions: (error) => ({ message: error }),
    commit: jest.fn(),
    selectNode: jest.fn(),
    content: "graph TD; a-->b",
    ...overrides,
  };
  const handle = createTextDiagramCard(config);
  document.body.appendChild(handle.root);
  return handle;
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const dblclick = (el: HTMLElement) =>
  el.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));

afterEach(() => {
  document.body.innerHTML = "";
});

describe("text diagram card → diagram viewer (spec 170)", () => {
  it("double-click opens the viewer with the rendered SVG", async () => {
    const openViewer = jest.fn();
    const handle = makeCard({ openViewer });
    await flush();
    dblclick(handle.root);
    expect(openViewer).toHaveBeenCalledWith(
      "<svg viewBox='0 0 1 1'></svg>",
      "graph TD; a-->b",
    );
    expect(handle.isEditing()).toBe(false);
    handle.destroy();
  });

  it("double-click on an empty diagram opens the split editor", async () => {
    const openViewer = jest.fn();
    const handle = makeCard({ openViewer, content: "" });
    await flush();
    dblclick(handle.root);
    expect(openViewer).not.toHaveBeenCalled();
    expect(handle.isEditing()).toBe(true);
    handle.destroy();
  });

  it("without openViewer, double-click edits inline as before", async () => {
    const handle = makeCard();
    await flush();
    dblclick(handle.root);
    expect(handle.isEditing()).toBe(true);
    handle.destroy();
  });
});

describe("text diagram card in edit mode", () => {
  // ProseMirror sets draggable on the root of a draggable node; a drag in the
  // source textarea then moved the whole card instead of selecting text.
  it("is not draggable while the source is edited, and is again after", async () => {
    const handle = makeCard();
    handle.root.draggable = true;
    await flush();
    dblclick(handle.root);
    expect(handle.isEditing()).toBe(true);
    expect(handle.root.draggable).toBe(false);
    const done = Array.from(handle.root.querySelectorAll("button")).find(
      (b) => b.textContent === "Apply to note",
    )!;
    done.click();
    expect(handle.isEditing()).toBe(false);
    expect(handle.root.draggable).toBe(true);
    handle.destroy();
  });

  it("cancels a drag that starts inside the editor", async () => {
    const handle = makeCard();
    await flush();
    dblclick(handle.root);
    const textarea = handle.root.querySelector("textarea")!;
    const drag = new Event("dragstart", { bubbles: true, cancelable: true });
    textarea.dispatchEvent(drag);
    expect(drag.defaultPrevented).toBe(true);
    handle.destroy();
  });

  it("leaves an undraggable card undraggable after editing", async () => {
    const handle = makeCard();
    handle.root.draggable = false;
    await flush();
    dblclick(handle.root);
    const cancel = Array.from(handle.root.querySelectorAll("button")).find(
      (b) => b.textContent === "Cancel",
    )!;
    cancel.click();
    expect(handle.root.draggable).toBe(false);
    handle.destroy();
  });
});

describe("diagramIndex", () => {
  const doc = {
    descendants(
      f: (node: { type: { name: string } }, pos: number) => boolean | void,
    ) {
      const nodes: [string, number][] = [
        ["mermaid", 0],
        ["paragraph", 5],
        ["ofk", 9],
        ["mermaid", 12],
      ];
      for (const [name, pos] of nodes) {
        if (f({ type: { name } }, pos) === false) return;
      }
    },
  };
  it("counts same-type nodes up to the position", () => {
    expect(diagramIndex(doc, "mermaid", 0)).toBe(1);
    expect(diagramIndex(doc, "mermaid", 12)).toBe(2);
    expect(diagramIndex(doc, "ofk", 9)).toBe(1);
  });
});
