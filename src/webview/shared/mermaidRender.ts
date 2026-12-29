/**
 * In-webview Mermaid rendering from the bundled dist/mermaid.min.js global,
 * shared by the diagram viewer's Edit source pane and the preview-first
 * diagram file editor (.mmd, spec 253). Config/theme match Mermaid fences.
 */
import { buildMermaidConfig } from "../extensions/mermaidTheme";

interface MermaidRuntime {
  initialize(config: unknown): void;
  parse(text: string): Promise<unknown>;
  render(id: string, text: string): Promise<{ svg: string }>;
}

declare global {
  interface Window {
    mermaid?: MermaidRuntime;
  }
}

export type MermaidRenderOutcome =
  { ok: true; svg: string } | { ok: false; message: string; reason?: string };

let mermaidCounter = 0;

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message.trim() || "Invalid diagram";
  if (typeof error === "string") return error.trim() || "Invalid diagram";
  return "Invalid diagram";
}

export async function renderMermaidSource(
  source: string,
): Promise<MermaidRenderOutcome> {
  const mermaid = window.mermaid;
  if (!mermaid) return { ok: false, message: "Mermaid is not available" };
  try {
    await mermaid.parse(source);
  } catch (error) {
    return {
      ok: false,
      message: "Mermaid could not render this diagram",
      reason: errorText(error),
    };
  }
  try {
    mermaid.initialize(buildMermaidConfig(false, document.body));
    const id = `viewer-mermaid-${Date.now()}-${++mermaidCounter}`;
    const { svg } = await mermaid.render(id, source);
    return { ok: true, svg };
  } catch (error) {
    return {
      ok: false,
      message: "Mermaid could not render this diagram",
      reason: errorText(error),
    };
  }
}
