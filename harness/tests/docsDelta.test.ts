/** @jest-environment node */
/**
 * flow-docs Phase 0/1: `node harness/bin/docs-delta.js` reports what changed
 * since the docs refresh marker. These cover its pure helpers.
 */
import * as path from "path";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
type Entry = [string, string];
type Diff = Record<string, { added: Entry[]; removed: Entry[] }>;
const d = createRequire(__filename)(
  path.join(REPO, "harness/lib/docsDelta.js"),
) as {
  readRefreshMarker(text: string): string | null;
  writeRefreshMarker(text: string, sha: string, date: string): string;
  contributedNames(
    pkg: object,
    strings?: Record<string, string>,
  ): Record<string, Record<string, string>>;
  diffNames(a: object, b: object): Diff;
  docsGaps(
    diff: Diff,
    docs: string,
  ): {
    undocumented: Array<{ kind: string; id: string; label: string }>;
    stale: Array<{ kind: string; id: string; label: string }>;
  };
  specsSince(
    specs: Array<{ dir: string; status: string }>,
    since: string,
  ): Array<{ dir: string }>;
  unreleasedEmpty(changelog: string): boolean;
  unroutedPages(pages: string[], config: string): string[];
};

const pkg = (commands: string[], tools: string[], settings: string[]) => ({
  contributes: {
    commands: commands.map((c) => ({ command: `x.${c}`, title: `%t.${c}%` })),
    languageModelTools: tools.map((name) => ({ name })),
    configuration: {
      properties: Object.fromEntries(settings.map((s) => [`flow.${s}`, {}])),
    },
  },
});
const strings = { "t.open": "Open diagram", "t.old": "Old thing" };

describe("docsDelta", () => {
  it("reads and moves the refresh marker", () => {
    const text =
      "Intro\n\nLast docs refresh: `8a858b1a` (2026-11-15). The site reflects it.\n";
    expect(d.readRefreshMarker(text)).toBe("8a858b1a");
    expect(d.readRefreshMarker("no marker")).toBeNull();
    const moved = d.writeRefreshMarker(text, "abc12345", "2026-12-01");
    expect(d.readRefreshMarker(moved)).toBe("abc12345");
    expect(moved).toContain("(2026-12-01). The site reflects it.");
  });

  it("resolves command titles and strips the setting prefix", () => {
    const n = d.contributedNames(
      pkg(["open"], ["flow_a"], ["indexer.enabled"]),
      strings,
    );
    expect(n.commands).toEqual({ "x.open": "Open diagram" });
    expect(n.tools).toEqual({ flow_a: "flow_a" });
    expect(n.settings).toEqual({
      "flow.indexer.enabled": "indexer.enabled",
    });
  });

  it("lists added names the docs miss and removed names they still mention", () => {
    const before = d.contributedNames(pkg(["old"], ["flow_old"], []), strings);
    const after = d.contributedNames(
      pkg(["open"], ["flow_new", "flow_doc"], ["a.b"]),
      strings,
    );
    const diff = d.diffNames(before, after);
    expect(diff.tools.added.map((e) => e[0])).toEqual(["flow_new", "flow_doc"]);
    expect(diff.tools.removed.map((e) => e[0])).toEqual(["flow_old"]);
    const gaps = d.docsGaps(
      diff,
      "Use **OPEN DIAGRAM** and `flow_doc`. `flow_old` is gone.",
    );
    expect(gaps.undocumented.map((g) => g.label)).toEqual(["flow_new", "a.b"]);
    expect(gaps.stale.map((g) => g.label)).toEqual(["flow_old"]);
  });

  it("keeps specs implemented since the date and those in validation", () => {
    const specs = [
      { dir: "160-a", status: "Implemented (2026-11-08)" },
      { dir: "170-b", status: "Implemented (2026-11-15)" },
      { dir: "168-c", status: "In validation (Windows)" },
      { dir: "171-d", status: "Draft" },
    ];
    expect(d.specsSince(specs, "2026-11-11").map((s) => s.dir)).toEqual([
      "170-b",
      "168-c",
    ]);
  });

  it("lists pages with no rewrites entry, ignoring index pages", () => {
    const config =
      "rewrites: { '03.diagrams/01.mermaid.md': 'diagrams/mermaid.md' }";
    expect(
      d.unroutedPages(
        [
          "index.md",
          "03.diagrams/01.mermaid.md",
          "03.diagrams/03.openflowkit.md",
        ],
        config,
      ),
    ).toEqual(["03.diagrams/03.openflowkit.md"]);
  });

  it("detects an empty [Unreleased] section", () => {
    const head = "# Changelog\n\n## [Unreleased](x)\n\n";
    expect(
      d.unreleasedEmpty(`${head}_Nothing yet._\n\n---\n\n## [1.0](y)\n`),
    ).toBe(true);
    expect(
      d.unreleasedEmpty(`${head}### Added\n- A thing\n\n## [1.0](y)\n`),
    ).toBe(false);
  });
});
