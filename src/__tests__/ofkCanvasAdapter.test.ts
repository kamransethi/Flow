import {
  canonicalText,
  interpretText,
} from "../../scripts/ofk-canvas/adapter/documentText";
import { isLocalUrl } from "../../scripts/ofk-canvas/adapter/networkGuard";
import { parseHostMessage } from "../../scripts/ofk-canvas/adapter/protocol";

describe("ofk canvas adapter (spec 174 P1)", () => {
  it("serialises canonical JSON with 2-space indent and a trailing newline", () => {
    expect(canonicalText({ a: [1] })).toBe('{\n  "a": [\n    1\n  ]\n}\n');
  });

  it("treats blank text as a new document and bad JSON as invalid", () => {
    expect(interpretText("  \n")).toEqual({ kind: "empty" });
    expect(interpretText('{"a":1}')).toEqual({ kind: "json", value: { a: 1 } });
    expect(interpretText("{nope").kind).toBe("invalid");
  });

  it("allows only same-origin, data and blob URLs", () => {
    const base = "https://file+.vscode-resource.vscode-cdn.net/ofk/index.html";
    expect(isLocalUrl("./assets/a.js", base)).toBe(true);
    expect(isLocalUrl("data:image/png;base64,AA", base)).toBe(true);
    expect(isLocalUrl("blob:https://x/1", base)).toBe(true);
    expect(isLocalUrl("https://api.github.com/x", base)).toBe(false);
    expect(isLocalUrl("http://127.0.0.1:43119/health", base)).toBe(false);
  });

  it("parses host messages and ignores everything else", () => {
    expect(
      parseHostMessage({ type: "OFK_CANVAS_LOAD", text: "", theme: "dark" }),
    ).toEqual({ type: "OFK_CANVAS_LOAD", text: "", theme: "dark" });
    expect(parseHostMessage({ type: "OFK_CANVAS_LOAD", text: "x" })).toEqual({
      type: "OFK_CANVAS_LOAD",
      text: "x",
      theme: "light",
    });
    expect(
      parseHostMessage({ type: "OFK_CANVAS_REPLACE", text: 3 }),
    ).toBeNull();
    expect(
      parseHostMessage({
        type: "OFK_CANVAS_AGENT_REQUEST",
        request: { id: "1" },
      }),
    ).toEqual({ type: "OFK_CANVAS_AGENT_REQUEST", request: { id: "1" } });
    expect(parseHostMessage("nope")).toBeNull();
  });
});
