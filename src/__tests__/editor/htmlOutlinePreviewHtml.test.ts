/**
 * Spec 158: the preview copy of the page and the bridge that runs inside it.
 */
import { parseHtmlOutline } from "../../editor/htmlOutlineModel";
import { buildPreviewDocument } from "../../editor/htmlOutlinePreviewHtml";
import {
  HTML_OUTLINE_PREVIEW_CHANNEL,
  htmlOutlinePreviewBridge,
  isPreviewMessage,
} from "../../shared/htmlOutlinePreview";

const SRC = `<!DOCTYPE html>
<html><head><title>T</title>
<script>var a = 1;</script>
<script src="deck.js"></script>
<script src="https://cdn.example.com/x.js"></script>
<script src="//cdn.example.com/y.js"></script>
</head><body>
<section class="slide"><h1>Hello <em>world</em></h1><p>Body</p></section>
</body></html>`;

function build(src = SRC): string {
  return buildPreviewDocument(src, parseHtmlOutline(src), { nonce: "N0NCE" });
}

/** Removes everything buildPreviewDocument inserts. */
function strip(preview: string): string {
  return preview
    .replace(/<script nonce="N0NCE">\(function[\s\S]*?<\/script>/, "")
    .replace(/ data-flow-outline-(seg|group)="[^"]*"/g, "")
    .replace(/ nonce="N0NCE"/g, "");
}

describe("buildPreviewDocument", () => {
  it("only inserts; removing the insertions gives back the file", () => {
    expect(strip(build())).toBe(SRC);
  });

  it("carries the slide-typing bridge and its guard in the same script (spec 163)", () => {
    const out = build();
    expect(out).toContain("htmlOutlineEditBridge");
    expect(out).toContain("htmlOutlineEditGuard");
    expect(out.match(/<script nonce="N0NCE">\(function/g)).toHaveLength(1);
  });

  it("puts the bridge right after the doctype and adds no <base>", () => {
    const out = build();
    expect(out).toMatch(/^<!DOCTYPE html><script nonce="N0NCE">\(function/);
    // Relative "#N" URLs must resolve against the srcdoc document itself.
    expect(out).not.toContain("<base");
  });

  it("gives the nonce to inline and local scripts only", () => {
    const out = build();
    expect(out).toContain(`<script nonce="N0NCE">var a = 1;`);
    expect(out).toContain(`<script nonce="N0NCE" src="deck.js">`);
    expect(out).toContain(`<script src="https://cdn.example.com/x.js">`);
    expect(out).toContain(`<script src="//cdn.example.com/y.js">`);
  });

  it("marks text parents with their segment ids and slides with their index", () => {
    const out = build();
    expect(out).toContain(`<title data-flow-outline-seg="0">`);
    expect(out).toContain(
      `<section data-flow-outline-group="0" class="slide">`,
    );
    expect(out).toContain(
      `<h1 data-flow-outline-seg="1">Hello <em data-flow-outline-seg="2">`,
    );
    expect(out).toContain(`<p data-flow-outline-seg="3">Body`);
  });
});

describe("htmlOutlinePreviewBridge", () => {
  let posted: unknown[];

  beforeEach(() => {
    posted = [];
    jest.spyOn(window, "postMessage").mockImplementation((m: unknown) => {
      posted.push(m);
    });
    document.body.innerHTML = `<section data-flow-outline-group="0">
      <h1 data-flow-outline-seg="1 2">Hello <b>x</b> world</h1>
      <p data-flow-outline-seg="3"><a href="https://example.com">link</a> Body</p></section>`;
  });

  afterEach(() => jest.restoreAllMocks());

  function send(data: Record<string, unknown>) {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { channel: HTML_OUTLINE_PREVIEW_CHANNEL, ...data },
        source: window,
      }),
    );
  }

  it("is self-contained, so it survives serialisation into the preview", () => {
    const run = new Function(`(${htmlOutlinePreviewBridge.toString()})();`);
    expect(() => run()).not.toThrow();
    expect(posted.filter(isPreviewMessage)).toContainEqual({
      channel: HTML_OUTLINE_PREVIEW_CHANNEL,
      type: "ready",
      mapped: 3,
    });
  });

  it("patches text in place without touching markup", () => {
    htmlOutlinePreviewBridge();
    send({
      type: "patch",
      changes: [
        // Fields hold the trimmed text; the run keeps its own spaces.
        { id: 2, text: "everyone" },
        { id: 3, text: "Changed" },
      ],
    });
    const h1 = document.querySelector("h1");
    expect(h1?.innerHTML).toBe("Hello <b>x</b> everyone");
    expect(document.querySelector("p")?.innerHTML).toBe(
      `<a href="https://example.com">link</a> Changed`,
    );
  });

  it("moves a hidden slide into view by hash when a field is revealed", () => {
    // The box around the text is drawn by the edit bridge (spec 163).
    htmlOutlinePreviewBridge();
    send({ type: "init", highlight: "red", scrollY: 0 });
    send({ type: "reveal", id: 3, anchor: 5 });
    expect(location.hash).toBe("#6");
  });

  it("ignores messages from anything but the panel", () => {
    htmlOutlinePreviewBridge();
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          channel: HTML_OUTLINE_PREVIEW_CHANNEL,
          type: "patch",
          changes: [{ id: 3, text: "x" }],
        },
        source: null,
      }),
    );
    expect(document.querySelector("p")?.textContent).toBe("link Body");
  });

  it("blocks link navigation inside the preview", () => {
    htmlOutlinePreviewBridge();
    const a = document.querySelector("a") as HTMLAnchorElement;
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    a.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
  });
});
