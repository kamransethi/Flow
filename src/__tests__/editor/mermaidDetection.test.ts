import { noteNeedsMermaid } from "../../editor/mermaidDetection";

describe("noteNeedsMermaid (spec 235 P0)", () => {
  it("returns false for plain notes and prose mentioning diagrams", () => {
    expect(noteNeedsMermaid("")).toBe(false);
    expect(noteNeedsMermaid("# Plain\n\nJust text.\n")).toBe(false);
    expect(noteNeedsMermaid("A note about media/flow.mmd files.\n")).toBe(
      false,
    );
    expect(noteNeedsMermaid("```js\nconst x = '```mermaid';\n```\n")).toBe(
      false,
    );
  });

  it.each([
    "```mermaid\ngraph TD\nA-->B\n```",
    "  ```mermaid\nflowchart LR\nA-->B\n```",
    "~~~mermaid\nsequenceDiagram\nA->>B: hi\n~~~",
    "text\n```MERMAID\npie\n```\nmore",
  ])("detects a mermaid fence: %s", (markdown) => {
    expect(noteNeedsMermaid(markdown)).toBe(true);
  });

  it("detects linked .mmd images and links", () => {
    expect(noteNeedsMermaid("![Flow](media/flow.mmd)")).toBe(true);
    expect(noteNeedsMermaid("![](./diagram.MMD?x=1)")).toBe(true);
    expect(noteNeedsMermaid("[source](<media/flow.mmd>)")).toBe(true);
    expect(noteNeedsMermaid("![[media/flow.mmd]]")).toBe(true);
  });

  it("does not treat an ordinary code fence as a mermaid fence", () => {
    expect(noteNeedsMermaid("```ts\nconst mermaid = 1;\n```\n")).toBe(false);
  });
});
