/** Spec 143 AC5: neutral dark palette, no hex literals in the graph panel. */
import * as fs from "fs";
import * as path from "path";

const root = path.resolve(__dirname, "../../../webview");
const graphCss = fs.readFileSync(
  path.join(root, "shared/themes/graph.css"),
  "utf8",
);

const tokenValue = (name: string): string | undefined =>
  new RegExp(`^\\s*${name}\\s*:\\s*([^;]+);`, "m")
    .exec(graphCss)?.[1]
    .trim()
    .toLowerCase();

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

describe("graph palette (spec 143)", () => {
  it("canvas background and edges resolve from Flow theme tokens", () => {
    expect(tokenValue("--graph-bg")).toBe("var(--color-bg)");
    expect(tokenValue("--graph-link")).toBe("var(--color-fg-subtle)");
  });

  it("graph token definitions contain no colour literals", () => {
    expect(graphCss).not.toMatch(
      /^\s*--graph-[a-z-]+\s*:[^;]*(#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\()/m,
    );
  });

  it("no hex colour literal appears under graph-panel/", () => {
    const offenders: string[] = [];
    for (const file of walk(path.join(root, "graph-panel"))) {
      const text = fs.readFileSync(file, "utf8");
      if (/#[0-9a-fA-F]{3,8}\b/.test(text.replace(/&#\d+;/g, ""))) {
        offenders.push(path.relative(root, file));
      }
    }
    expect(offenders).toEqual([]);
  });
});
