/**
 * Registry CLI fences: markdown fence parse/serialize for ```d2 and ```dot.
 */
import {
  parseCliDiagramFence,
  renderCliDiagramFence,
} from "../../webview/extensions/cliDiagram";
import { diagramFormatById } from "../../shared/diagramFormats";

describe("CLI diagram fence parse and serialize", () => {
  it("parses a registered fence language only", () => {
    const d2 = diagramFormatById("d2");
    const dot = diagramFormatById("dot");
    expect(d2 && dot).toBeTruthy();
    if (!d2 || !dot) return;
    const token = {
      type: "code",
      codeBlockStyle: null,
      lang: "d2",
      text: "a -> b",
    };
    expect(parseCliDiagramFence(d2, token as never)).toBe("a -> b");
    expect(parseCliDiagramFence(dot, token as never)).toBeNull();
    expect(
      parseCliDiagramFence(d2, {
        ...token,
        codeBlockStyle: "indented",
      } as never),
    ).toBeNull();
  });

  it("round-trips the fence source", () => {
    const body = "digraph G {\n  a -> b;\n}";
    expect(renderCliDiagramFence("dot", body)).toBe(
      "```dot\ndigraph G {\n  a -> b;\n}\n```",
    );
  });
});
