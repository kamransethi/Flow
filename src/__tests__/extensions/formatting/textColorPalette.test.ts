/** @jest-environment jsdom */

import * as fs from "fs";
import * as path from "path";
import { DOMParser, DOMSerializer, Node as PMNode } from "@tiptap/pm/model";
import { productionMarkdownPipeline } from "../../helpers/productionSchema";
import {
  TEXT_COLOR_FILE_HEX,
  TEXT_COLOR_NAMES,
  textColorNameForHex,
} from "../../../shared/textColorPalette";
import {
  TEXT_COLOR_OPTIONS,
  getPreferredTextColor,
  textColorCssValue,
  textColorOptionValue,
} from "../../../webview/utils/textColor";
import { textColorRenderAttrs } from "../../../webview/extensions/textColor";

const THEMES = path.join(__dirname, "../../../webview/shared/themes");
const themeValue = (file: string, name: string): string | undefined =>
  fs
    .readFileSync(path.join(THEMES, file), "utf8")
    .match(new RegExp(`--text-color-${name}:\\s*([^;]+);`))?.[1]
    .trim();

describe("named text colours (C-08)", () => {
  it("the picker offers Default plus the 9 names", () => {
    expect(TEXT_COLOR_OPTIONS.map((o) => o.label)).toEqual([
      "Default",
      "Gray",
      "Brown",
      "Orange",
      "Yellow",
      "Green",
      "Blue",
      "Purple",
      "Pink",
      "Red",
    ]);
    expect(TEXT_COLOR_OPTIONS[0]).toEqual({
      label: "Default",
      value: "",
      name: null,
    });
  });

  it.each(TEXT_COLOR_NAMES)(
    "%s writes its Flow light hex and is defined in both themes",
    (name) => {
      expect(themeValue("flow-light.css", name)?.toLowerCase()).toBe(
        TEXT_COLOR_FILE_HEX[name].toLowerCase(),
      );
      expect(themeValue("flow-dark.css", name)).toBeTruthy();
      expect(textColorNameForHex(TEXT_COLOR_FILE_HEX[name])).toBe(name);
    },
  );

  it.each([
    ["#EF5350", "red"],
    ["#c2185b", "pink"],
    ["#7B1FA2", "purple"],
    ["#42A5F5", "blue"],
    ["#26A69A", "green"],
    ["#388E3C", "green"],
    ["#FFA000", "yellow"],
    ["#F57C00", "orange"],
  ])("legacy %s maps to %s", (hex, name) => {
    expect(textColorNameForHex(hex)).toBe(name);
    expect(textColorCssValue(hex)).toBe(`var(--text-color-${name})`);
  });

  it("unknown values render as written", () => {
    expect(textColorNameForHex("#123456")).toBeNull();
    expect(textColorCssValue("#123456")).toBe("#123456");
    expect(textColorRenderAttrs("#123456")).toEqual({
      style: "color: #123456",
    });
  });

  it("a legacy hex selects its named option and preferred colour", () => {
    expect(textColorOptionValue("#E53935")).toBe(
      TEXT_COLOR_FILE_HEX.red.toLowerCase(),
    );
    localStorage.setItem("flow-floating-font-color", "#E53935");
    expect(getPreferredTextColor()).toBe(TEXT_COLOR_FILE_HEX.red);
    localStorage.setItem("flow-floating-font-color", "#123456");
    expect(getPreferredTextColor()).toBe(TEXT_COLOR_FILE_HEX.blue);
  });

  it("known hex renders the theme token, keeping the hex as fallback", () => {
    expect(textColorRenderAttrs("#EF5350")).toEqual({
      style: "color: #EF5350; color: var(--text-color-red, #EF5350)",
      "data-text-color": "red",
      "data-color": "#EF5350",
    });
  });
});

describe("text colour round-trip through the production pipeline", () => {
  const { schema, markdown } = productionMarkdownPipeline();

  it.each([
    'Some <span style="color: #EF5350">legacy red</span> text.',
    'A <span style="color: #1D4ED8">named blue</span> word.',
    'An <span style="color: #123456">unknown</span> colour.',
    'Mixed <span style="color: #26A69A">**bold teal**</span> run.',
  ])("is byte-identical: %s", (md) => {
    const doc = PMNode.fromJSON(schema, markdown.parse(md));
    expect(markdown.serialize(doc.toJSON() as never)).toBe(md);
  });

  it("renders known hex through the named token in the DOM", () => {
    const doc = PMNode.fromJSON(
      schema,
      markdown.parse('X <span style="color: #EF5350">red</span>'),
    );
    const dom = DOMSerializer.fromSchema(schema).serializeFragment(doc.content);
    const host = document.createElement("div");
    host.appendChild(dom);
    const span = host.querySelector("span[data-text-color]") as HTMLElement;
    expect(span.getAttribute("data-text-color")).toBe("red");
    expect(span.getAttribute("data-color")).toBe("#EF5350");
    expect(span.getAttribute("style")).toContain("var(--text-color-red");

    // Copy/paste: parsing the rendered span keeps the stored hex.
    const reparsed = DOMParser.fromSchema(schema).parse(host);
    expect(JSON.stringify(reparsed.toJSON())).toContain('"color":"#EF5350"');
  });
});
