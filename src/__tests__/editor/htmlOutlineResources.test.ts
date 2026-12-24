/**
 * Spec 158 / ADR 0014: local resources are inlined into the preview copy,
 * and nothing outside the allowed roots or of an unknown type is read.
 */
import {
  inlineLocalResources,
  resolveLocalRef,
  scanAttributes,
} from "../../editor/htmlOutlineResources";

const enc = (s: string) => new TextEncoder().encode(s);
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

function reader(files: Record<string, string>) {
  const read = jest.fn(async (p: string) =>
    p in files ? enc(files[p]) : undefined,
  );
  return read;
}

async function inline(html: string, files: Record<string, string>, extra = {}) {
  const read = reader(files);
  const result = await inlineLocalResources(html, {
    baseDir: "/ws/deck",
    roots: ["/ws"],
    read,
    ...extra,
  });
  return { ...result, read };
}

describe("resolveLocalRef", () => {
  it("resolves relative and file paths, and ignores remote, data and fragment refs", () => {
    expect(resolveLocalRef("img/a.png", "/ws/deck")).toBe("/ws/deck/img/a.png");
    expect(resolveLocalRef("../shared/a.css?v=2#x", "/ws/deck")).toBe(
      "/ws/shared/a.css",
    );
    expect(resolveLocalRef("a%20b.png", "/ws/my deck")).toBe(
      "/ws/my deck/a b.png",
    );
    expect(resolveLocalRef("x.png", "/ws/#1 deck")).toBe("/ws/#1 deck/x.png");
    for (const r of [
      "https://x/a.png",
      "//cdn/a.js",
      "data:image/png;base64,AA",
      "#top",
      "mailto:a@b",
      "",
    ]) {
      expect(resolveLocalRef(r, "/ws/deck")).toBeUndefined();
    }
  });
});

describe("scanAttributes", () => {
  it("finds quoted, single-quoted and unquoted values", () => {
    const tag = `<img  src="a.png" alt='x y' data-k=v hidden>`;
    const found = scanAttributes(tag, 0).map((a) => [
      a.name,
      tag.slice(a.valueStart, a.valueEnd),
      a.quoted,
    ]);
    expect(found).toEqual([
      ["src", "a.png", true],
      ["alt", "x y", true],
      ["data-k", "v", false],
    ]);
  });
});

describe("inlineLocalResources", () => {
  it("inlines images, srcset, stylesheets with their url()s, and scripts", async () => {
    const html = `<link rel="stylesheet" href="s.css"><img src="a.svg" srcset="a.svg 1x, b.png 2x">
<script src=app.js></script><p style="background:url('bg.png')">t</p>
<style>@import "more.css"; .x{background:url(bg.png)}</style>`;
    const {
      html: out,
      inlined,
      skipped,
    } = await inline(html, {
      "/ws/deck/s.css": ".a{background:url(img/c.png)}",
      "/ws/deck/img/c.png": "C",
      "/ws/deck/a.svg": "<svg/>",
      "/ws/deck/b.png": "B",
      "/ws/deck/app.js": "1",
      "/ws/deck/bg.png": "G",
      "/ws/deck/more.css": ".m{}",
    });
    expect(skipped).toEqual([]);
    expect(inlined).toBe(7);
    const css = `.a{background:url(data:image/png;base64,${b64("C")})}`;
    expect(out).toContain(`href="data:text/css;base64,${b64(css)}"`);
    expect(out).toContain(`src="data:image/svg+xml;base64,${b64("<svg/>")}"`);
    expect(out).toContain(
      `srcset="data:image/svg+xml;base64,${b64("<svg/>")} 1x, data:image/png;base64,${b64("B")} 2x"`,
    );
    expect(out).toContain(
      `<script src="data:text/javascript;base64,${b64("1")}">`,
    );
    expect(out).toContain(
      `style="background:url('data:image/png;base64,${b64("G")}')"`,
    );
    expect(out).toContain(`@import "data:text/css;base64,${b64(".m{}")}"`);
    expect(out).toContain(
      `.x{background:url(data:image/png;base64,${b64("G")})}`,
    );
  });

  it("never reads outside the roots or files of unknown type, and leaves remote URLs", async () => {
    const html = `<img src="../../etc/passwd.png"><img src="notes.txt"><img src="https://x/a.png"><link rel="icon" href="i.png">`;
    const { html: out, read, skipped } = await inline(html, {});
    expect(out).toBe(html);
    expect(read).not.toHaveBeenCalled();
    expect(skipped).toEqual(["../../etc/passwd.png", "notes.txt"]);
  });

  it("skips files over the size caps", async () => {
    const { html: out, skipped } = await inline(
      `<img src="big.png"><img src="ok.png">`,
      { "/ws/deck/big.png": "x".repeat(20), "/ws/deck/ok.png": "y" },
      { maxFileBytes: 10 },
    );
    expect(out).toContain(`<img src="big.png">`);
    expect(out).toContain(`data:image/png;base64,${b64("y")}`);
    expect(skipped).toEqual(["big.png"]);
  });

  it("reads each file once and keeps fragments (SVG sprites)", async () => {
    const { html: out, read } = await inline(
      `<img src="s.svg#a"><img src="s.svg#b">`,
      { "/ws/deck/s.svg": "<svg/>" },
    );
    expect(read).toHaveBeenCalledTimes(1);
    expect(out).toContain(`base64,${b64("<svg/>")}#b"`);
  });

  it("escapes quotes when rewriting a style attribute", async () => {
    const { html: out } = await inline(
      `<p style='font-family:"A B"; background:url(bg.png)'>t</p>`,
      { "/ws/deck/bg.png": "G" },
    );
    expect(out).toContain(
      `style='font-family:"A B"; background:url(data:image/png;base64,${b64("G")})'`,
    );
  });
});
