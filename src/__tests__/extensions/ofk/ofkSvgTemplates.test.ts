/** @jest-environment jsdom */
/** Spec 168: real engine renders of every template survive sanitising intact. */
import * as fs from "fs";
import * as path from "path";
import { buildSideBundles, SIDE_BUNDLES_DIR } from "../../helpers/sideBundles";
import { loadOfkEngine } from "../../../core/graph/ofkEngine";
import { OFK_TEMPLATES } from "../../../webview/ofkTemplates";
import { sanitizeOfkSvg } from "../../../webview/extensions/ofkSvg";

const COUNTED = ["path", "rect", "text", "circle", "line", "g", "use", "image"];

describe("sanitizeOfkSvg on real engine output", () => {
  beforeAll(() => {
    buildSideBundles();
  }, 120000);

  it.each(OFK_TEMPLATES.map((t) => [t.family, t.source]))(
    "%s keeps its drawing elements",
    async (_family, source) => {
      const engine = loadOfkEngine(SIDE_BUNDLES_DIR);
      const r = await engine.render(source);
      const raw = new DOMParser().parseFromString(r.svg!, "image/svg+xml");
      const clean = sanitizeOfkSvg(r.svg!)!;
      for (const tag of COUNTED) {
        expect(clean.querySelectorAll(tag).length).toBe(
          raw.getElementsByTagName(tag).length,
        );
      }
      expect(clean.querySelectorAll("*").length).toBe(
        raw.querySelectorAll("*").length - 1,
      );
      expect(hrefs(clean)).toEqual(hrefs(raw.documentElement));
    },
  );

  it("keeps every icon image of an architecture diagram", async () => {
    const engine = loadOfkEngine(SIDE_BUNDLES_DIR);
    const source = fs.readFileSync(
      path.join(__dirname, "..", "..", "fixtures", "ofk", "aws.ofk"),
      "utf8",
    );
    const r = await engine.render(source);
    const raw = new DOMParser().parseFromString(r.svg!, "image/svg+xml");
    const icons = hrefs(raw.documentElement).filter((h) =>
      h.startsWith("data:image/"),
    );
    expect(icons.length).toBeGreaterThan(0);
    expect(hrefs(sanitizeOfkSvg(r.svg!)!)).toEqual(hrefs(raw.documentElement));
  });
});

/** Every href on `<image>` and `<use>`, in document order. */
function hrefs(root: Element): string[] {
  return Array.from(root.querySelectorAll("image, use")).map(
    (el) => el.getAttribute("href") ?? el.getAttribute("xlink:href") ?? "",
  );
}
