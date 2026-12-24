import * as fs from "fs";
import * as path from "path";

const root = path.resolve(__dirname, "../../webview");
const graphCss = fs.readFileSync(
  path.join(root, "shared/themes/graph.css"),
  "utf8",
);

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "__tests__") walk(full, out);
    } else if (
      /\.(ts|css)$/.test(entry.name) &&
      !entry.name.includes(".generated.")
    ) {
      out.push(full);
    }
  }
  return out;
}

describe("graph tokens", () => {
  const defined = new Set(
    [...graphCss.matchAll(/^\s*(--graph-[a-z-]+)\s*:/gm)].map((m) => m[1]),
  );

  it("defines every --graph-* token used by the graph panel", () => {
    const used = new Set<string>();
    for (const file of walk(path.join(root, "graph-panel"))) {
      const text = fs.readFileSync(file, "utf8");
      for (const m of text.matchAll(/--graph-[a-z-]+/g)) used.add(m[0]);
    }
    expect(used.size).toBeGreaterThan(0);
    const missing = [...used].filter((t) => !defined.has(t));
    expect(missing).toEqual([]);
  });

  it("defines the core canvas token set", () => {
    for (const t of [
      "--graph-bg",
      "--graph-node",
      "--graph-label-muted",
      "--graph-label-active",
      "--graph-label-missing",
      "--graph-link",
      "--graph-accent",
      "--graph-missing",
    ]) {
      expect(defined.has(t)).toBe(true);
    }
  });

  it("defines the categorical palette and link tokens (spec 125)", () => {
    for (const t of [
      "--graph-attachment",
      "--graph-image",
      "--graph-backlink",
      "--graph-link-active",
      "--graph-node-icon",
      "--graph-palette-blue",
      "--graph-palette-other",
    ]) {
      expect(defined.has(t)).toBe(true);
    }
  });

  it("retires the split missing/broken tokens (spec 130)", () => {
    expect(defined.has("--graph-placeholder")).toBe(false);
    expect(defined.has("--graph-broken")).toBe(false);
  });

  it("keeps hex colour literals out of the graph panel sources (P-02)", () => {
    const offenders: string[] = [];
    for (const file of walk(path.join(root, "graph-panel"))) {
      const text = fs.readFileSync(file, "utf8");
      for (const m of text.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
        offenders.push(`${path.relative(root, file)}: ${m[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("derives every graph token from shared Flow theme tokens without literals", () => {
    const declarations = [
      ...graphCss.matchAll(/^\s*(--graph-[a-z-]+)\s*:\s*([^;]+);/gm),
    ];
    expect(declarations.length).toBeGreaterThan(20);
    for (const [, name, value] of declarations) {
      const raw = value.trim();
      expect(`${name}: ${raw}`).not.toMatch(
        /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|\b0x[0-9a-fA-F]{6}\b/,
      );
      expect(`${name}: ${raw}`).toMatch(/\bvar\(--[a-z-]+/);
    }
  });

  it("keeps the graph panel free of --vscode-* variables", () => {
    for (const file of walk(path.join(root, "graph-panel"))) {
      expect(fs.readFileSync(file, "utf8")).not.toMatch(/var\(--vscode-/);
    }
  });

  it("keeps quoted RGB/RGBA shorthand out of graph panel sources", () => {
    const offenders: string[] = [];
    for (const file of walk(path.join(root, "graph-panel"))) {
      const text = fs.readFileSync(file, "utf8");
      if (
        /["'][rR][gG][bB]a?\(/.test(text) ||
        /#[0-9a-fA-F]{3,8}\b/.test(text)
      ) {
        offenders.push(path.relative(root, file));
      }
    }
    expect(offenders).toEqual([]);
  });
});
