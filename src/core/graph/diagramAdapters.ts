/**
 * Host-twin adapters for bundled and side-bundle diagram engines (spec 276
 * FR-005): static SVG for export and agent validation.
 */

import {
  registerDiagramAdapter,
  type DiagramAdapter,
  type DiagramAdapterContext,
  type DiagramAdapterResult,
} from "../../shared/diagramAdapter";
import { renderExcalidrawSvg } from "../../shared/excalidrawSvgFallback";
import type { OfkEngine } from "./ofkEngine";

function renderExcalidrawSource(source: string): DiagramAdapterResult {
  try {
    const scene = JSON.parse(source) as {
      elements?: unknown[];
      appState?: { viewBackgroundColor?: string } | null;
    };
    const svg = renderExcalidrawSvg(scene);
    return svg
      ? { svg }
      : { svg: "", unavailable: "The drawing has nothing to draw" };
  } catch {
    return { svg: "", unavailable: "The stored drawing is not valid JSON" };
  }
}

export function createOfkHostAdapter(engine: OfkEngine): DiagramAdapter {
  const render = async (
    source: string,
    context: DiagramAdapterContext,
  ): Promise<DiagramAdapterResult> => {
    const result = await engine.render(source, {
      view: context.view ?? null,
      theme: context.theme,
    });
    if (result.svg) {
      return {
        svg: result.svg,
        views: result.views,
        view: result.view,
        problems: result.problems,
      };
    }
    return {
      svg: "",
      problems: result.problems,
      unavailable:
        result.unavailable ??
        result.problems[0]?.message ??
        "OpenFlowKit could not render this diagram",
    };
  };
  return {
    id: "ofk",
    engineKind: "side-bundle",
    render,
    renderStatic: render,
  };
}

export const excalidrawHostAdapter: DiagramAdapter = {
  id: "excalidraw",
  engineKind: "bundled",
  async render(source: string): Promise<DiagramAdapterResult> {
    return renderExcalidrawSource(source);
  },
  async renderStatic(source: string): Promise<DiagramAdapterResult> {
    return renderExcalidrawSource(source);
  },
};

export function registerHostDiagramAdapters(engine: OfkEngine): void {
  registerDiagramAdapter(createOfkHostAdapter(engine));
  registerDiagramAdapter(excalidrawHostAdapter);
}
