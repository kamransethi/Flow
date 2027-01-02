/**
 * Webview adapters for bundled and side-bundle diagram engines (spec 276
 * FR-005). CLI engines render through the CLI seam and need no adapter.
 */

import {
  registerDiagramAdapter,
  type DiagramAdapter,
  type DiagramAdapterContext,
  type DiagramAdapterResult,
} from "../../shared/diagramAdapter";
import { renderExcalidrawSvg } from "../../shared/excalidrawSvgFallback";
import { renderMermaidSource } from "../shared/mermaidRender";
import { requestOfkRender } from "./ofkRenderClient";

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

export const mermaidAdapter: DiagramAdapter = {
  id: "mermaid",
  engineKind: "bundled",
  async render(source: string): Promise<DiagramAdapterResult> {
    const result = await renderMermaidSource(source);
    if (result.ok) return { svg: result.svg };
    return {
      svg: "",
      unavailable: result.reason
        ? `${result.message}: ${result.reason}`
        : result.message,
    };
  },
  async renderStatic(): Promise<DiagramAdapterResult> {
    return {
      svg: "",
      unavailable: "Mermaid static export uses the CLI renderer",
    };
  },
};

export const ofkAdapter: DiagramAdapter = {
  id: "ofk",
  engineKind: "side-bundle",
  async render(
    source: string,
    context: DiagramAdapterContext,
  ): Promise<DiagramAdapterResult> {
    const result = await requestOfkRender(
      source,
      context.view ?? null,
      context.theme,
    );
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
  },
  async renderStatic(): Promise<DiagramAdapterResult> {
    return {
      svg: "",
      unavailable: "OpenFlowKit static export uses the host twin",
    };
  },
};

export const excalidrawAdapter: DiagramAdapter = {
  id: "excalidraw",
  engineKind: "bundled",
  async render(source: string): Promise<DiagramAdapterResult> {
    return renderExcalidrawSource(source);
  },
  async renderStatic(source: string): Promise<DiagramAdapterResult> {
    return renderExcalidrawSource(source);
  },
};

registerDiagramAdapter(mermaidAdapter);
registerDiagramAdapter(ofkAdapter);
registerDiagramAdapter(excalidrawAdapter);
