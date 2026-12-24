/** @jest-environment jsdom */

jest.mock("../../../webview/extensions/ofkRenderClient", () => ({
  requestOfkRender: jest.fn(),
}));

import { requestOfkRender } from "../../../webview/extensions/ofkRenderClient";
import {
  Ofk,
  parseOfkMarkdown,
  renderOfkFence,
} from "../../../webview/extensions/ofk";

const request = jest.mocked(requestOfkRender);

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"></svg>';

function flush(): Promise<void> {
  return new Promise((r) => setTimeout(r, 0));
}

function nodeView(attrs: Record<string, unknown>, text = "a -> b") {
  const factory = (
    Ofk as unknown as {
      config: {
        addNodeView: () => (a: unknown) => {
          dom: HTMLElement;
          update: (n: unknown) => boolean;
          destroy: () => void;
        };
      };
    }
  ).config.addNodeView.call({});
  const setNodeMarkup = jest.fn(() => "tr");
  const dispatch = jest.fn();
  const view = factory({
    node: { attrs, textContent: text, type: { name: "ofk" } },
    getPos: () => 0,
    editor: {
      commands: { setNodeSelection: jest.fn() },
      view: {
        dispatch,
        state: {
          doc: { nodeAt: () => ({ attrs, content: { size: text.length } }) },
          tr: { setNodeMarkup },
        },
      },
    },
  });
  return { view, setNodeMarkup, dispatch };
}

describe("ofk markdown", () => {
  const tok = (lang: string, text = "a -> b", raw?: string) => ({
    type: "code",
    lang,
    text,
    raw: raw ?? `\`\`\`${lang}\n${text}\n\`\`\``,
  });

  it("parses a plain fence and one with a view info string", () => {
    expect(parseOfkMarkdown(tok("ofk"))).toEqual({
      view: null,
      extras: [],
      text: "a -> b",
    });
    expect(
      parseOfkMarkdown(tok('ofk view="Main \\"x\\"" future')),
    ).toMatchObject({
      view: 'Main "x"',
      extras: ["future"],
    });
  });

  it("ignores other languages and indented code", () => {
    expect(parseOfkMarkdown(tok("mermaid"))).toBeNull();
    expect(parseOfkMarkdown(tok("ofkx"))).toBeNull();
    expect(
      parseOfkMarkdown({ ...tok("ofk"), codeBlockStyle: "indented" }),
    ).toBeNull();
  });

  it("serialises keeping the info string", () => {
    expect(renderOfkFence({ view: null, extras: [] }, "a -> b\n")).toBe(
      "```ofk\na -> b\n```",
    );
    const info = 'ofk view="Main \\"x\\"" future';
    const t = parseOfkMarkdown(tok(info))!;
    expect(renderOfkFence(t, t.text)).toBe("```" + info + "\na -> b\n```");
  });

  it("has priority 200 and is a code block node", () => {
    expect(Ofk.config.priority).toBe(200);
    expect(Ofk.config.code).toBe(true);
    expect(Ofk.config.draggable).toBe(true);
  });
});

describe("ofk node view", () => {
  beforeEach(() => request.mockReset());

  it("renders the host SVG and request carries the view", async () => {
    request.mockResolvedValue({
      svg: SVG,
      family: "flowchart",
      views: [],
      view: null,
      problems: [],
    });
    const { view } = nodeView({ view: "V", extras: [] });
    await flush();
    expect(request).toHaveBeenCalledWith("a -> b", "V", "light");
    expect(view.dom.querySelector("svg")).not.toBeNull();
    view.destroy();
  });

  it("shows a picker for several views and persists the choice", async () => {
    request.mockResolvedValue({
      svg: SVG,
      family: "flowchart",
      views: ["One", "Two"],
      view: "One",
      problems: [],
    });
    const { view, setNodeMarkup } = nodeView({ view: null, extras: [] });
    await flush();
    const select = view.dom.querySelector("select") as HTMLSelectElement;
    expect(select).not.toBeNull();
    select.value = "Two";
    select.dispatchEvent(new Event("change"));
    expect(setNodeMarkup).toHaveBeenCalledWith(0, undefined, {
      view: "Two",
      extras: [],
    });
    expect(request).toHaveBeenLastCalledWith("a -> b", "Two", "light");
    view.destroy();
  });

  it("shows no picker for a single view", async () => {
    request.mockResolvedValue({
      svg: SVG,
      family: "",
      views: ["Only"],
      view: "Only",
      problems: [],
    });
    const { view } = nodeView({ view: null, extras: [] });
    await flush();
    expect(view.dom.querySelector("select")).toBeNull();
    view.destroy();
  });

  it("shows per-line problems in the error state", async () => {
    request.mockResolvedValue({
      svg: null,
      family: "",
      views: [],
      view: null,
      problems: [
        {
          line: 3,
          col: 1,
          severity: "error",
          code: "E001",
          message: "bad edge",
        },
      ],
    });
    const { view } = nodeView({ view: null, extras: [] });
    await flush();
    expect(view.dom.textContent).toContain("Line 3: bad edge");
    view.destroy();
  });

  it("drops a stale reply when the source changed meanwhile", async () => {
    let first!: (r: unknown) => void;
    request.mockImplementationOnce(
      () => new Promise((r) => (first = r)) as never,
    );
    request.mockResolvedValueOnce({
      svg: SVG,
      family: "",
      views: [],
      view: null,
      problems: [],
    });
    const { view } = nodeView({ view: null, extras: [] });
    view.update({
      type: { name: "ofk" },
      attrs: { view: null },
      textContent: "c -> d",
    });
    await flush();
    first({
      svg: null,
      family: "",
      views: [],
      view: null,
      problems: [],
      unavailable: "late",
    });
    await flush();
    expect(view.dom.textContent).not.toContain("late");
    expect(view.dom.querySelector("svg")).not.toBeNull();
    view.destroy();
  });
});
