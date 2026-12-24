/** @jest-environment jsdom */

/**
 * Spec 146 AC 11, 12: the fallback to a full serialize (with exactly one
 * logged reason) when the source map is missing or stale, and the save-abort
 * contract on both paths.
 */

import {
  isMarkdownSerializationError,
  getEditorMarkdownForSync,
} from "../../../webview/utils/markdownSerialization";
import { makeLoadedEditor, replaceWord } from "../../helpers/sourceMapEditor";
import { makeSyncEditor } from "../../helpers/syncSaveEditor";

const SRC =
  "* star one\n* star two\n\nThe quick brown fox with _emph_.\n\n# Heading\n\nTail *x*\n";

let spies: jest.SpyInstance[] = [];
let sink: jest.SpyInstance[] = [];
beforeEach(() => {
  sink = (["warn", "log", "info", "error"] as const).map((m) =>
    jest.spyOn(console, m).mockImplementation(() => {}),
  );
  spies = sink;
});
afterEach(() => spies.forEach((s) => s.mockRestore()));

/** Log lines that name the source map / splice / untouched-source fallback. */
const fallbackLines = () =>
  sink
    .flatMap((s) => s.mock.calls)
    .map((c) => c.map(String).join(" "))
    .filter((l) => /source map|untouched source|splice/i.test(l));

function save(fn: () => string): { out: string; error: unknown } {
  try {
    return { out: fn(), error: undefined };
  } catch (e) {
    return { out: "", error: e };
  }
}

describe("AC11: fallback", () => {
  it("a splice-path save logs nothing about a fallback", () => {
    const fx = makeLoadedEditor(SRC);
    fx.edit((d) => replaceWord(d, "quick", "slow"));
    expect(fx.save()).toBe(SRC.replace("quick", "slow"));
    expect(fallbackLines()).toHaveLength(0);
  });

  it("with no source map it serializes every block and logs one reason", () => {
    // makeSyncEditor builds its document directly, never via the load path.
    const { editor } = makeSyncEditor(SRC);
    const out = getEditorMarkdownForSync(editor as never);
    expect(out).toContain("quick brown fox");
    expect(out).toContain("# Heading");
    expect(out).toContain("Tail");
    expect(fallbackLines()).toHaveLength(1);
  });

  it("a map built from different text than the editor holds is not used", () => {
    const fx = makeLoadedEditor(SRC);
    // The document is replaced behind the map's back (no load call): the
    // baseline no longer describes it, so every block must be serialized.
    const other = fx.parseBlock("Completely _different_ text\n\n* x\n* y\n");
    fx.edit((d) => {
      d.content = other;
    });
    const out = fx.save();
    expect(out).toContain("different");
    expect(out).toContain("x");
    expect(out).not.toContain("quick brown fox");
    expect(out).not.toContain("Tail");
    expect(fallbackLines()).toHaveLength(1);
  });

  it("a stale map never drops a block", () => {
    const fx = makeLoadedEditor(SRC);
    fx.edit((d) => {
      d.content = [...(d.content ?? []), ...(d.content ?? [])];
    });
    const out = fx.save();
    expect(out.split("# Heading").length - 1).toBe(2);
    expect(out.split("Tail").length - 1).toBe(2);
  });
});

describe("AC12: save abort is preserved", () => {
  it("a throwing serializer for an edited block raises MarkdownSerializationError (splice path)", () => {
    const fx = makeLoadedEditor(SRC, { throwOnBlockType: "heading" });
    fx.edit((d) => replaceWord(d, "Heading", "Changed"));
    const { error } = save(() => fx.save());
    expect(isMarkdownSerializationError(error)).toBe(true);
  });

  it("a throwing serializer raises on the fallback path too", () => {
    const { editor } = makeSyncEditor(SRC, { throwOnBlockType: "heading" });
    const { error } = save(() => getEditorMarkdownForSync(editor as never));
    expect(isMarkdownSerializationError(error)).toBe(true);
  });

  it("an untouched block whose serializer would throw does not block the save", () => {
    const fx = makeLoadedEditor(SRC, { throwOnBlockType: "heading" });
    fx.edit((d) => replaceWord(d, "quick", "slow"));
    const { out, error } = save(() => fx.save());
    expect(error).toBeUndefined();
    expect(out).toBe(SRC.replace("quick", "slow"));
  });
});
