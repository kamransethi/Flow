/**
 * Entry of `dist/side-bundles/mermaid-parse.js` (ADR 0020): Mermaid's parser
 * for Node, loaded on demand by `loadMermaidParser` in the MCP server and the
 * extension host. Built by scripts/build-side-bundles.js with `dompurify`
 * aliased to `mermaidPurifyStub.ts`.
 */
import mermaid from "mermaid";

export async function parse(source: string): Promise<{ diagramType: string }> {
  const result = await mermaid.parse(source);
  return { diagramType: result ? result.diagramType : "" };
}
