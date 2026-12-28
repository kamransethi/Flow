/**
 * Spec 146 AC 10 (host side), 13, 14: `DocumentSync.applyEdit` issues ONE
 * ranged replace covering only the text that changed (common prefix and
 * suffix trimmed), converts the webview's LF text to the document's EOL, and
 * applying that single replace to the old text yields exactly the new text.
 */

import * as vscode from "vscode";
import { DocumentSync } from "../../../editor/handlers/documentSyncHandler";

const LF = 1;
const CRLF = 2;

type Pos = { line: number; character: number };

/** A document mock with real offset <-> position conversion for any EOL mix. */
function makeDoc(text: string, eol: number) {
  const offsetAt = (p: Pos): number => {
    const lines = text.split(/(?<=\n)/);
    let off = 0;
    for (let i = 0; i < p.line; i++) off += (lines[i] ?? "").length;
    return off + p.character;
  };
  const positionAt = (offset: number): Pos => {
    const before = text.slice(0, offset);
    const line = (before.match(/\n/g) ?? []).length;
    return { line, character: offset - (before.lastIndexOf("\n") + 1) };
  };
  return {
    doc: {
      uri: {
        toString: () => "file:///workspace/test.md",
        scheme: "file",
        fsPath: "/workspace/test.md",
      },
      eol,
      getText: jest.fn(() => text),
      lineCount: text.split("\n").length,
      positionAt: jest.fn(positionAt),
      offsetAt: jest.fn(offsetAt),
    } as never,
    offsetAt,
  };
}

type Replace = { range: { start: Pos; end: Pos }; text: string };

async function run(
  oldText: string,
  webviewText: string,
  eol: number,
  setup?: (sync: DocumentSync) => void,
) {
  (vscode.workspace.applyEdit as jest.Mock).mockClear();
  (vscode.workspace.applyEdit as jest.Mock).mockResolvedValue(true);
  const { doc, offsetAt } = makeDoc(oldText, eol);
  const sync = new DocumentSync(() => ({}) as never);
  setup?.(sync);
  await sync.applyEdit(webviewText, doc);
  const calls = (vscode.workspace.applyEdit as jest.Mock).mock.calls;
  if (calls.length === 0) return { calls: 0, replaces: [] as Replace[] };
  const edit = calls[0][0] as { replaces: Replace[] };
  const applied = (() => {
    let out = oldText;
    // single replace expected; apply in reverse order if several
    for (const r of [...edit.replaces].reverse()) {
      out =
        out.slice(0, offsetAt(r.range.start)) +
        r.text +
        out.slice(offsetAt(r.range.end));
    }
    return out;
  })();
  return { calls: calls.length, replaces: edit.replaces, applied, offsetAt };
}

beforeEach(() => jest.clearAllMocks());

describe("AC13: minimal host edit", () => {
  it("replaces only the changed word with one ranged replace", async () => {
    const oldText = "# Title\n\nThe quick brown fox.\n\nTail\n";
    const newText = "# Title\n\nThe slow brown fox.\n\nTail\n";
    const r = await run(oldText, newText, LF);
    expect(r.calls).toBe(1);
    expect(r.replaces).toHaveLength(1);
    expect(r.replaces[0].text).toBe("slow");
    const start = r.offsetAt!(r.replaces[0].range.start);
    const end = r.offsetAt!(r.replaces[0].range.end);
    expect(oldText.slice(start, end)).toBe("quick");
  });

  it("does not use a whole-document range when a prefix or suffix is shared", async () => {
    const oldText = "aaa\nbbb\nccc\n";
    const r = await run(oldText, "aaa\nBBB\nccc\n", LF);
    const start = r.offsetAt!(r.replaces[0].range.start);
    const end = r.offsetAt!(r.replaces[0].range.end);
    expect(end - start).toBeLessThan(oldText.length);
    expect(start).toBeGreaterThan(0);
    expect(end).toBeLessThan(oldText.length);
  });

  it("identical text issues no edit", async () => {
    const r = await run("same\n", "same\n", LF);
    expect(r.calls).toBe(0);
  });

  it("text that differs only by EOL style issues no edit", async () => {
    const r = await run("a\r\nb\r\n", "a\nb\n", CRLF);
    expect(r.calls).toBe(0);
  });
});

describe("pending image reconciliation (spec 235 P0)", () => {
  it("completes a persisted token on the next edit, escaping whitespace", async () => {
    const r = await run(
      "note\n",
      "note\n\n![alt](flow-pending-image:img-1)\n",
      LF,
      (sync) => sync.recordPendingImageResult("img-1", "./my images/x.png"),
    );
    expect(r.applied).toBe("note\n\n![alt](<./my images/x.png>)\n");
  });

  it("removes a persisted token for a failed upload", async () => {
    const r = await run(
      "note\n",
      "note\n\n![alt](flow-pending-image:img-2)\n",
      LF,
      (sync) => sync.recordPendingImageResult("img-2", null),
    );
    expect(r.applied).toBe("note\n\n");
  });

  it("leaves an unknown token untouched", async () => {
    const r = await run(
      "note\n",
      "note\n\n![alt](flow-pending-image:other)\n",
      LF,
    );
    expect(r.applied).toBe("note\n\n![alt](flow-pending-image:other)\n");
  });
});

describe("AC10 (host side): CRLF documents", () => {
  it("keeps CRLF on every line and covers only the edited text", async () => {
    const oldText = "one\r\ntwo\r\nthree four\r\nfive\r\n";
    const r = await run(oldText, "one\ntwo\nthree FOUR\nfive\n", CRLF);
    expect(r.replaces).toHaveLength(1);
    expect(r.replaces[0].text).toBe("FOUR");
    expect(r.applied).toBe("one\r\ntwo\r\nthree FOUR\r\nfive\r\n");
  });

  it("a replacement that adds lines is written with CRLF", async () => {
    const oldText = "a\r\nb\r\n";
    const r = await run(oldText, "a\nnew1\nnew2\nb\n", CRLF);
    expect(r.applied).toBe("a\r\nnew1\r\nnew2\r\nb\r\n");
    expect(r.replaces[0].text).not.toMatch(/(^|[^\r])\n/);
  });

  it("a mixed-EOL file keeps its line endings outside the edited range", async () => {
    const oldText = "lf line\nCRLF line\r\nedit me\nlast\r\n";
    const r = await run(oldText, "lf line\nCRLF line\nedited\nlast\n", CRLF);
    expect(r.applied!.startsWith("lf line\nCRLF line\r\n")).toBe(true);
    expect(r.applied!.endsWith("\nlast\r\n")).toBe(true);
    expect(r.applied).toContain("edited");
    expect(r.applied).not.toContain("edit me");
  });
});

describe("AC14: apply-to-old equals new", () => {
  const toEol = (s: string, eol: number) =>
    eol === CRLF ? s.replace(/\n/g, "\r\n") : s;

  const cases: Array<[string, string, string]> = [
    ["empty old", "", "brand new\n"],
    ["empty new", "all gone\n", ""],
    ["insert only", "head\ntail\n", "head\ninserted\ntail\n"],
    ["delete only", "head\ngone\ntail\n", "head\ntail\n"],
    ["append", "abc", "abcdef"],
    ["prepend", "def", "abcdef"],
    ["overlapping repeats", "aaaa", "aaaaaa"],
    ["shrinking repeats", "aaaaaa", "aaaa"],
    ["whole replace", "xyz\n", "123\n"],
    ["multi-line change", "a\nb\nc\nd\n", "a\nB\nC\nd\n"],
  ];

  describe.each([
    ["LF", LF],
    ["CRLF", CRLF],
  ])("%s document", (_n, eol) => {
    it.each(cases)("%s", async (_name, o, n) => {
      const r = await run(toEol(o, eol), n, eol);
      if (toEol(o, eol).replace(/\r\n/g, "\n") === n) {
        expect(r.calls).toBe(0);
        return;
      }
      expect(r.replaces).toHaveLength(1);
      expect(r.applied).toBe(toEol(n, eol));
    });
  });

  it("never splits a surrogate pair at the boundary", async () => {
    // Two emoji that share their high surrogate: the common prefix would end
    // between the halves of the pair.
    const oldText = "x \u{1F600} y\n";
    const newText = "x \u{1F601} y\n";
    const r = await run(oldText, newText, LF);
    expect(r.applied).toBe(newText);
    const text = r.replaces[0].text;
    expect(text).toBe("\u{1F601}");
    const start = r.offsetAt!(r.replaces[0].range.start);
    const end = r.offsetAt!(r.replaces[0].range.end);
    expect(oldText.slice(start, end)).toBe("\u{1F600}");
  });

  it("property: random single edits always apply back to the new text", async () => {
    let seed = 1234567;
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % n;
    };
    const alphabet = ["a", "b", " ", "\n", "\u{1F600}", "é", "|", "*"];
    const word = (len: number) =>
      Array.from({ length: len }, () => alphabet[rnd(alphabet.length)]).join(
        "",
      );
    for (let i = 0; i < 60; i++) {
      const base = word(rnd(30));
      const cut = rnd(base.length + 1);
      const cutEnd = cut + rnd(base.length - cut + 1);
      const edited = base.slice(0, cut) + word(rnd(6)) + base.slice(cutEnd);
      for (const eol of [LF, CRLF]) {
        const oldText = toEol(base, eol);
        const r = await run(oldText, edited, eol);
        if (oldText.replace(/\r\n/g, "\n") === edited) {
          expect(r.calls).toBe(0);
        } else {
          expect(r.replaces).toHaveLength(1);
          expect(r.applied).toBe(toEol(edited, eol));
        }
      }
    }
  });
});
