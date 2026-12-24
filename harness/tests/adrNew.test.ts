/** @jest-environment node */
/**
 * adr:new scaffolding (docs/adr/README.md): creates a valid ADR file under
 * docs/adr with the next free id, refreshes the generated index and TSV
 * catalog, and refuses taken ids, duplicate slugs and malformed names.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const {
  createAdr,
  collectAdrs,
  parseAdr,
  CATALOG_FILE,
  INDEX_BEGIN,
  INDEX_END,
} = createRequire(__filename)(path.join(REPO, "harness/lib/adrCatalog.js")) as {
  createAdr(
    root: string,
    opts: { name?: string; id?: string; title?: string; today?: string },
  ): { id: string; title: string; file: string };
  collectAdrs(root: string): Array<{ id: string; file: string }>;
  parseAdr(text: string, file: string): Record<string, unknown>;
  CATALOG_FILE: string;
  INDEX_BEGIN: string;
  INDEX_END: string;
};

function adr(id: string): string {
  return [
    "---",
    `id: "${id}"`,
    `title: "Rule ${id}"`,
    "status: active",
    'date: "2026-01-01"',
    "---",
    "",
    `# ADR ${id} — Rule ${id}`,
    "",
    "## Rule",
    "Do the thing.",
    "",
  ].join("\n");
}

function fixture(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "adr-new-"));
  const dir = path.join(root, "docs/adr");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, "README.md"),
    `# ADRs\n\n${INDEX_BEGIN}\n${INDEX_END}\n`,
  );
  fs.writeFileSync(path.join(dir, "0001-first.md"), adr("0001"));
  fs.writeFileSync(path.join(dir, "0007-seventh.md"), adr("0007"));
  return root;
}

describe("adr:new", () => {
  let root: string;
  beforeEach(() => {
    root = fixture();
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it("picks the next free id, writes valid front matter and refreshes the catalog", () => {
    const result = createAdr(root, {
      name: "Local HTTP Bridge",
      today: "2026-12-21",
    });
    expect(result.id).toBe("0008");
    expect(result.title).toBe("Local HTTP Bridge");
    expect(result.file).toBe("docs/adr/0008-local-http-bridge.md");
    const text = fs.readFileSync(path.join(root, result.file), "utf8");
    expect(text).toContain('id: "0008"');
    expect(text).toContain('title: "Local HTTP Bridge"');
    expect(text).toContain("status: proposed");
    expect(text).toContain("# ADR 0008 — Local HTTP Bridge");
    for (const section of ["## Rule", "## Enforcement", "## Why"]) {
      expect(text).toContain(section);
    }
    expect(parseAdr(text, result.file)).toMatchObject({
      id: "0008",
      status: "proposed",
    });
    const entries = collectAdrs(root);
    expect(entries.map((entry) => entry.id)).toEqual(["0001", "0007", "0008"]);
    const readme = fs.readFileSync(
      path.join(root, "docs/adr/README.md"),
      "utf8",
    );
    expect(readme).toContain("[0008](0008-local-http-bridge.md)");
    const catalog = fs.readFileSync(path.join(root, CATALOG_FILE), "utf8");
    expect(catalog).toContain(
      "0008\tLocal HTTP Bridge\tproposed\t2026-12-21\tdocs/adr/0008-local-http-bridge.md",
    );
  });

  it("refuses a taken id, a duplicate slug and a malformed name", () => {
    expect(() => createAdr(root, { name: "Another", id: "0007" })).toThrow(
      /ADR 0007 already exists/,
    );
    expect(() => createAdr(root, { name: "First" })).toThrow(
      /slug "first" already exists/,
    );
    expect(() => createAdr(root, { name: "!!!" })).toThrow(/kebab-case name/);
    expect(
      fs
        .readdirSync(path.join(root, "docs/adr"))
        .filter((f) => f.endsWith(".md"))
        .sort(),
    ).toEqual(["0001-first.md", "0007-seventh.md", "README.md"]);
  });

  it("escapes a quoted title, rejects a bad date and leaves no file behind", () => {
    const quoted = createAdr(root, {
      name: "Quoted",
      title: 'The "quoted" ADR',
      today: "2026-12-21",
    });
    const text = fs.readFileSync(path.join(root, quoted.file), "utf8");
    expect(text).toContain('title: "The \\"quoted\\" ADR"');
    expect(parseAdr(text, quoted.file)).toMatchObject({
      id: "0008",
      title: 'The "quoted" ADR',
    });
    expect(() =>
      createAdr(root, { name: "Bad date", today: "2026/12/21" }),
    ).toThrow(/date must be YYYY-MM-DD/);
    expect(
      fs
        .readdirSync(path.join(root, "docs/adr"))
        .filter((name) => name.startsWith("0009-")),
    ).toEqual([]);
  });

  it("runs from the CLI with ADR_NEW_ROOT and rejects a missing option value", () => {
    const cli = path.join(REPO, "harness/bin/adr-new.js");
    const missing = spawnSync(
      process.execPath,
      [cli, "Missing value", "--title"],
      {
        cwd: root,
        env: { ...process.env, ADR_NEW_ROOT: root },
        encoding: "utf8",
      },
    );
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain("--title needs a value");
  });

  it("runs from the CLI with ADR_NEW_ROOT", () => {
    const cli = path.join(REPO, "harness/bin/adr-new.js");
    const run = spawnSync(process.execPath, [cli, "CLI ADR"], {
      cwd: root,
      env: { ...process.env, ADR_NEW_ROOT: root },
      encoding: "utf8",
    });
    expect(run.status).toBe(0);
    expect(run.stdout).toContain("docs/adr/0008-cli-adr.md");
    expect(fs.existsSync(path.join(root, "docs/adr/0008-cli-adr.md"))).toBe(
      true,
    );
  });
});
