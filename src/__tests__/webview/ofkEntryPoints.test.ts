/**
 * Spec 168 (T015/T016): OpenFlowKit entry points and chrome exclusions.
 */
import * as fs from "fs";
import * as path from "path";
import {
  EDITOR_COMMAND_IDS,
  EDITOR_COMMAND_META,
} from "../../shared/editorCommandMeta";
import {
  OFK_TEMPLATES,
  OFK_DEFAULT_TEMPLATE,
} from "../../webview/ofkTemplates";
import { CODE_BLOCK_LANGUAGES } from "../../webview/extensions/codeBlockShikiWithUi";

const read = (rel: string): string =>
  fs.readFileSync(path.join(__dirname, "..", "..", rel), "utf8");

describe("OpenFlowKit commands", () => {
  it("registers the slash/palette and code-block commands", () => {
    expect(EDITOR_COMMAND_IDS).toEqual(
      expect.arrayContaining(["ofk.architecture", "codeBlock.ofk"]),
    );
    const arch = EDITOR_COMMAND_META.find((m) => m.id === "ofk.architecture");
    expect(arch?.label).toBe("Insert architecture diagram (OpenFlowKit)");
    expect(arch?.surfaces).toEqual(
      expect.arrayContaining(["slash", "palette"]),
    );
    const block = EDITOR_COMMAND_META.find((m) => m.id === "codeBlock.ofk");
    expect(block?.label).toBe("OpenFlowKit code block");
  });

  it("inserts an ofk fence from the registry", () => {
    const src = read("webview/core/editorCommands.ts");
    expect(src).toContain('id: "ofk.architecture"');
    expect(src).toContain("\\`\\`\\`ofk");
    expect(read("webview/core/builtinCommands.ts")).toContain(
      '["codeBlock.ofk", "ofk"]',
    );
  });

  it("offers OpenFlowKit in the language list", () => {
    expect(CODE_BLOCK_LANGUAGES).toContainEqual({
      value: "ofk",
      label: "OpenFlowKit",
    });
  });

  it("starts every template with the pragma", () => {
    expect(OFK_TEMPLATES).toHaveLength(10);
    for (const t of OFK_TEMPLATES)
      expect(t.source.startsWith("%% ofk 1\n")).toBe(true);
    expect(OFK_DEFAULT_TEMPLATE).toBe(OFK_TEMPLATES[0].source);
  });
});

describe("OpenFlowKit chrome exclusions", () => {
  it.each([
    "webview/extensions/blockGapIndicator.ts",
    "webview/extensions/spellCheck.ts",
    "webview/extensions/HashtagDecoration.ts",
  ])("%s knows the ofk node", (file) => {
    expect(read(file)).toContain('"ofk"');
  });

  it("leaves ofk fences to their own rule", () => {
    expect(read("webview/extensions/codeFenceInput.ts")).toContain('"ofk"');
  });

  it("treats the ofk source overlay as an embedded editor", () => {
    expect(read("webview/features/image/clipboardHandling.ts")).toContain(
      ".ofk-source-overlay",
    );
  });

  it("scales ofk cards in presentation mode", () => {
    const css = read("webview/features/presentation.css");
    expect(css).toContain(".ofk-render-block svg");
    expect(css).toContain(".ofk-split-wrapper");
  });
});
