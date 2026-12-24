/** @jest-environment node */
/**
 * The ADR index in docs/adr/README.md and docs/adr/adr-catalog.tsv are
 * generated from each ADR's YAML front matter by
 * harness/gen/generate-adr-catalog.js; this guards that they are current and
 * that bad front matter or broken references fail validation.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import { createRequire } from "module";

const ROOT = path.resolve(__dirname, "../..");
const SCRIPT = path.join(ROOT, "harness/gen/generate-adr-catalog.js");

const { collectAdrs, parseAdr, renderCatalogTsv } = createRequire(__filename)(
  path.join(ROOT, "harness/lib/adrCatalog.js"),
) as {
  collectAdrs(root: string): Array<{
    id: string;
    title: string;
    status: string;
    date: string;
    file: string;
  }>;
  parseAdr(text: string, file: string): Record<string, unknown>;
  renderCatalogTsv(
    entries: Array<Record<string, unknown> & { file: string }>,
  ): string;
};

function adr(id: string, extra = ""): string {
  return [
    "---",
    `id: "${id}"`,
    `title: "Rule ${id}"`,
    "status: active",
    'date: "2026-01-01"',
    extra,
    "---",
    "",
    `# ADR ${id} — Rule ${id}`,
    "",
    "## Rule",
    "Do the thing.",
    "",
  ]
    .filter((line) => line !== undefined)
    .join("\n");
}

function fixture(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "flow-adr-"));
  for (const [file, text] of Object.entries(files)) {
    const abs = path.join(root, file);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text);
  }
  return root;
}

describe("ADR catalog", () => {
  it("is up to date (generate:adr-catalog --check)", () => {
    const result = spawnSync(process.execPath, [SCRIPT, "--check"], {
      encoding: "utf8",
    });
    expect(result.stdout + result.stderr).toContain("up to date");
    expect(result.status).toBe(0);
  });

  it("lists every ADR file in the TSV catalog with unique ids", () => {
    const entries = collectAdrs(ROOT);
    const ids = entries.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    const files = entries
      .map((entry) => entry.file)
      .filter((file) => file.startsWith("docs/adr/"));
    expect(ids.length).toBe(files.length);
    expect(ids.length).toBeGreaterThan(0);
    const tsv = fs.readFileSync(
      path.join(ROOT, "docs/adr/adr-catalog.tsv"),
      "utf8",
    );
    expect(tsv.split("\n")[0]).toBe(
      "id\ttitle\tstatus\tdate\tpath\tamends\tamendedBy\trelated",
    );
    for (const entry of entries) expect(tsv).toContain(`\n${entry.id}\t`);
  });

  it("rejects missing front matter, bad status and heading mismatch", () => {
    expect(() =>
      parseAdr("# ADR 0001 — No front matter\n", "docs/adr/x.md"),
    ).toThrow(/missing YAML front matter/);
    const badStatus = adr("0001").replace("status: active", "status: done");
    expect(() => parseAdr(badStatus, "docs/adr/x.md")).toThrow(
      /status must be one of/,
    );
    const badHeading = adr("0001").replace(
      "# ADR 0001 — Rule 0001",
      "# ADR 0001 — Other",
    );
    expect(() => parseAdr(badHeading, "docs/adr/x.md")).toThrow(
      /heading must be/,
    );
  });

  it("rejects duplicate ids and links to missing ADRs", () => {
    const duplicate = fixture({
      "docs/adr/a.md": adr("0001"),
      "docs/adr/b.md": adr("0001"),
    });
    expect(() => collectAdrs(duplicate)).toThrow(/duplicate ADR id 0001/);

    const missing = fixture({
      "docs/adr/a.md": adr("0001", 'related: ["0002"]'),
    });
    expect(() => collectAdrs(missing)).toThrow(/references missing ADR 0002/);
  });

  it("renders a tab-separated row per ADR", () => {
    const tsv = renderCatalogTsv([
      {
        id: "0001",
        title: "Rule 0001",
        status: "active",
        date: "2026-01-01",
        file: "docs/adr/0001-rule.md",
        amends: [],
        amendedBy: [],
        related: [],
      },
    ]);
    expect(tsv).toBe(
      "id\ttitle\tstatus\tdate\tpath\tamends\tamendedBy\trelated\n" +
        "0001\tRule 0001\tactive\t2026-01-01\tdocs/adr/0001-rule.md\t\t\t\n",
    );
  });
});
