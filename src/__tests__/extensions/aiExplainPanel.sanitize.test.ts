/**
 * @jest-environment jsdom
 *
 * Spec 136, criteria 13-14: whatever HTML the renderer yields for LLM output
 * is sanitised before it reaches the DOM, at both render sites (finished turn
 * and streaming chunk). Legitimate output is kept and links get
 * rel="noopener noreferrer".
 *
 * The hostile cases stub marked so the test does not depend on how the
 * renderer happens to escape; the panel must not trust its HTML.
 */

type SessionModule = typeof import("../../webview/extensions/aiExplainSession");
type PanelModule = typeof import("../../webview/extensions/aiExplainPanel");

const HOSTILE_HTML = [
  "<h2>Summary</h2>",
  "<script>window.__pwned = 1</script>",
  '<img src="x" onerror="window.__pwned = 2">',
  '<iframe src="https://evil.example"></iframe>',
  "<style>body{display:none}</style>",
  '<p style="position:fixed" onclick="window.__pwned = 3">Click</p>',
  '<a href="javascript:alert(1)">js</a>',
  '<a href="JaVaScRiPt:alert(1)">js mixed case</a>',
  '<a href="data:text/html,<script>alert(1)</script>">data</a>',
  '<a href="https://example.com/ok" onmouseover="x()">safe</a>',
  '<a href="mailto:a@example.com">mail</a>',
  "<ul><li>one</li><li><strong>two</strong> and <em>three</em></li></ul>",
  "<table><thead><tr><th>A</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table>",
  "<pre><code>const a = 1;</code></pre>",
  "<p>Use <code>npm test</code></p>",
].join("");

interface Loaded {
  session: SessionModule;
  panel: PanelModule;
}

function load(markdownItHtml?: string): Loaded {
  jest.resetModules();
  jest.doMock("../../webview/core/inspectorHost", () => ({
    openInspector: jest.fn(),
    toggleInspector: jest.fn(),
    isInspectorOpen: jest.fn(() => false),
  }));
  jest.doMock("../../webview/core/extensionEventBus", () => ({
    emitExtensionEvent: jest.fn(),
    onExtensionEvent: jest.fn(),
  }));
  if (markdownItHtml !== undefined) {
    jest.doMock("marked", () => ({
      Marked: class FakeMarked {
        parse(): string {
          return markdownItHtml;
        }
      },
    }));
  } else {
    jest.dontMock("marked");
  }
  /* eslint-disable @typescript-eslint/no-require-imports */
  return {
    session: require("../../webview/extensions/aiExplainSession"),
    panel: require("../../webview/extensions/aiExplainPanel"),
  };
  /* eslint-enable @typescript-eslint/no-require-imports */
}

let container: HTMLElement;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  (window as unknown as { __pwned?: number }).__pwned = 0;
});

afterEach(() => {
  document.body.innerHTML = "";
});

function bubble(): HTMLElement {
  const el = container.querySelector<HTMLElement>(".ui-ai-assistant");
  if (!el) throw new Error("no assistant bubble");
  return el;
}

function expectNoActiveContent(root: HTMLElement): void {
  expect(
    root.querySelectorAll("script, iframe, style, object, embed"),
  ).toHaveLength(0);
  const withOnAttr = Array.from(root.querySelectorAll("*")).filter((el) =>
    el.getAttributeNames().some((n) => n.toLowerCase().startsWith("on")),
  );
  expect(withOnAttr).toEqual([]);
  expect(root.querySelectorAll("[style]")).toHaveLength(0);
  const hrefs = Array.from(root.querySelectorAll("[href], [src]")).map((el) =>
    (el.getAttribute("href") ?? el.getAttribute("src") ?? "")
      .trim()
      .toLowerCase(),
  );
  expect(hrefs.filter((h) => h.startsWith("javascript:"))).toEqual([]);
  expect(hrefs.filter((h) => h.startsWith("data:text/html"))).toEqual([]);
}

function expectLegitContentKept(root: HTMLElement): void {
  expect(root.querySelector("h2")?.textContent).toBe("Summary");
  expect(root.querySelectorAll("ul > li")).toHaveLength(2);
  expect(root.querySelector("li strong")?.textContent).toBe("two");
  expect(root.querySelector("li em")?.textContent).toBe("three");
  expect(root.querySelector("table th")?.textContent).toBe("A");
  expect(root.querySelector("table td")?.textContent).toBe("1");
  expect(root.querySelector("pre > code")?.textContent).toBe("const a = 1;");
  expect(root.querySelector("p > code")?.textContent).toBe("npm test");
  const https = root.querySelector<HTMLAnchorElement>('a[href^="https:"]');
  expect(https?.getAttribute("href")).toBe("https://example.com/ok");
  const rel = (https?.getAttribute("rel") ?? "").split(/\s+/);
  expect(rel).toEqual(expect.arrayContaining(["noopener", "noreferrer"]));
  expect(root.querySelector('a[href^="mailto:"]')).not.toBeNull();
}

describe("AI answer rendering with a hostile renderer output", () => {
  it("sanitises a finished turn and keeps legitimate markup", () => {
    const l = load(HOSTILE_HTML);
    l.session.finishAiTurn("ignored by the stub");
    l.panel.mountAiTab(container);
    expectNoActiveContent(bubble());
    expectLegitContentKept(bubble());
    expect((window as unknown as { __pwned: number }).__pwned).toBe(0);
  });

  it("sanitises a streaming chunk", async () => {
    const l = load(HOSTILE_HTML);
    l.session.startAiAssistantTurn("summary");
    l.panel.mountAiTab(container);
    l.session.streamAiText("ignored by the stub");
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expectNoActiveContent(bubble());
    expectLegitContentKept(bubble());
  });

  it("sanitises a turn restored when the tab is mounted while streaming", () => {
    const l = load(HOSTILE_HTML);
    l.session.startAiAssistantTurn("summary");
    l.session.streamAiText("partial");
    l.panel.mountAiTab(container);
    expectNoActiveContent(bubble());
  });
});

describe("AI answer rendering with the real markdown renderer", () => {
  const MARKDOWN = [
    "## Summary",
    "",
    "- one",
    "- **two** and *three*",
    "",
    "| A |",
    "| - |",
    "| 1 |",
    "",
    "```",
    "const a = 1;",
    "```",
    "",
    "Use `npm test`, see [site](https://example.com/ok) or [mail](mailto:a@example.com).",
  ].join("\n");

  it("renders legitimate output unchanged and hardens links", () => {
    const l = load();
    l.session.finishAiTurn(MARKDOWN);
    l.panel.mountAiTab(container);
    const root = bubble();
    expect(root.querySelector("h2")?.textContent).toBe("Summary");
    expect(root.querySelectorAll("ul > li")).toHaveLength(2);
    expect(root.querySelector("table td")?.textContent).toBe("1");
    expect(root.querySelector("pre > code")?.textContent).toContain(
      "const a = 1;",
    );
    const link = root.querySelector<HTMLAnchorElement>(
      'a[href="https://example.com/ok"]',
    );
    expect((link?.getAttribute("rel") ?? "").split(/\s+/)).toEqual(
      expect.arrayContaining(["noopener", "noreferrer"]),
    );
    expect(root.querySelector('a[href^="mailto:"]')).not.toBeNull();
  });

  it("never lets raw script, handlers or javascript: links through", () => {
    const l = load();
    l.session.finishAiTurn(
      [
        "<script>window.__pwned = 1</script>",
        '<img src=x onerror="window.__pwned = 2">',
        "[x](javascript:alert(1)) [y](data:text/html;base64,PHNjcmlwdD4=)",
        "<iframe src='https://evil.example'></iframe>",
      ].join("\n\n"),
    );
    l.panel.mountAiTab(container);
    expectNoActiveContent(bubble());
  });
});
