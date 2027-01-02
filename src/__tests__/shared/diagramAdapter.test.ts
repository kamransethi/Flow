/** @jest-environment node */
import {
  getDiagramAdapter,
  listDiagramAdapters,
  registerDiagramAdapter,
  resetDiagramAdaptersForTest,
  type DiagramAdapter,
} from "../../shared/diagramAdapter";
import { diagramFormatById } from "../../shared/diagramFormats";
import {
  createOfkHostAdapter,
  excalidrawHostAdapter,
} from "../../core/graph/diagramAdapters";

beforeEach(() => resetDiagramAdaptersForTest());

describe("diagram adapter contract", () => {
  it("covers preview render, host-twin static SVG, theme, mount and dispose", async () => {
    const disposed = jest.fn();
    const unmounted = jest.fn();
    const adapter: DiagramAdapter = {
      id: "demo",
      engineKind: "bundled",
      async render(source, context) {
        return { svg: `<svg data-theme="${context.theme}">${source}</svg>` };
      },
      async renderStatic(source, context) {
        return { svg: `<svg data-static="${context.theme}">${source}</svg>` };
      },
      mount(_target, result, context) {
        expect(result.svg).toContain(context.theme);
        return unmounted;
      },
      dispose: disposed,
    };
    registerDiagramAdapter(adapter);
    expect(getDiagramAdapter("demo")).toBe(adapter);
    expect(listDiagramAdapters()).toEqual([adapter]);

    const preview = await adapter.render("a -> b", { theme: "dark" });
    expect(preview.svg).toBe('<svg data-theme="dark">a -> b</svg>');
    const staticSvg = await adapter.renderStatic("a -> b", { theme: "light" });
    expect(staticSvg.svg).toBe('<svg data-static="light">a -> b</svg>');

    const target = {} as HTMLElement;
    const unmount = adapter.mount?.(target, preview, { theme: "dark" });
    expect(typeof unmount).toBe("function");
    unmount?.();
    expect(unmounted).toHaveBeenCalledTimes(1);
    adapter.dispose?.();
    expect(disposed).toHaveBeenCalledTimes(1);
  });

  it("renders a bundled Excalidraw scene to static SVG", async () => {
    const scene = JSON.stringify({
      elements: [
        {
          type: "rectangle",
          x: 0,
          y: 0,
          width: 100,
          height: 50,
          strokeColor: "#000000",
          backgroundColor: "transparent",
        },
      ],
    });
    const result = await excalidrawHostAdapter.renderStatic(scene, {
      theme: "light",
    });
    expect(result.svg).toContain("<svg");
    expect(result.svg).toContain("<rect");
    const bad = await excalidrawHostAdapter.renderStatic("not json", {
      theme: "light",
    });
    expect(bad.svg).toBe("");
    expect(bad.unavailable).toMatch(/not valid JSON/);
  });

  it("renders a side-bundle OFK engine with theme and view", async () => {
    const render = jest.fn(async () => ({
      svg: "<svg/>",
      family: "flow",
      views: ["main"],
      view: "main",
      problems: [],
    }));
    const adapter = createOfkHostAdapter({ render } as never);
    const result = await adapter.renderStatic("a -> b", {
      theme: "dark",
      view: "main",
    });
    expect(result.svg).toBe("<svg/>");
    expect(render).toHaveBeenCalledWith("a -> b", {
      view: "main",
      theme: "dark",
    });
  });

  it("requires no adapter module for a CLI row", () => {
    expect(diagramFormatById("d2")?.engine.kind).toBe("cli");
    expect(diagramFormatById("d2")?.engine.adapter).toBeNull();
    expect(diagramFormatById("dot")?.engine.adapter).toBeNull();
  });
});
