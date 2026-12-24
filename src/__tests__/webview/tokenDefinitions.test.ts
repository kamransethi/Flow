/**
 * Guards against `var(--x)` references that nothing defines: an undefined
 * custom property silently resolves to `initial` (e.g. transparent backgrounds).
 */
import * as fs from "fs";
import * as path from "path";

const WEBVIEW_DIR = path.resolve(__dirname, "../../webview");

/** Shrink-only: names that cannot be resolved. Never add to this list. */
const UNDEFINED_ALLOWLIST: readonly string[] = [];

function collectSources(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectSources(full, out);
    } else if (
      /\.(css|ts|tsx)$/.test(entry.name) &&
      !entry.name.endsWith(".generated.css")
    ) {
      out.push(full);
    }
  }
  return out;
}

describe("webview custom properties", () => {
  it("defines every var(--name) used in webview sources", () => {
    const defined = new Set<string>();
    const used = new Map<string, string>();

    for (const file of collectSources(WEBVIEW_DIR)) {
      const text = fs.readFileSync(file, "utf8");
      for (const m of text.matchAll(/(--[\w-]+)\s*:/g)) defined.add(m[1]);
      for (const m of text.matchAll(/setProperty\(\s*["'`](--[\w-]+)/g)) {
        defined.add(m[1]);
      }
      for (const m of text.matchAll(/var\(\s*(--[\w-]+)/g)) {
        if (!used.has(m[1])) used.set(m[1], path.relative(WEBVIEW_DIR, file));
      }
    }

    const undefinedNames = [...used.keys()].filter(
      (name) =>
        !name.endsWith("-") && // template-literal prefix such as `var(--accent-${x})`
        !name.startsWith("--vscode-") &&
        !defined.has(name) &&
        !UNDEFINED_ALLOWLIST.includes(name),
    );

    expect(
      undefinedNames.map((n) => `${n} (first used in ${used.get(n)})`),
    ).toEqual([]);
  });

  it("keeps the allowlist free of names that are now defined", () => {
    expect(UNDEFINED_ALLOWLIST).toEqual([]);
  });
});

// Spec 144 AC 10: a custom property must never be defined in terms of itself
// (`--font-sans: var(--font-sans)` only worked by cascade-layer order).
describe("custom property self-references", () => {
  it("no custom property declaration refers to itself", () => {
    const offenders: string[] = [];
    for (const file of collectSources(WEBVIEW_DIR)) {
      if (!file.endsWith(".css")) continue;
      const css = fs
        .readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "");
      for (const m of css.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+)/g)) {
        const refs = [...m[2].matchAll(/var\(\s*(--[\w-]+)/g)].map((r) => r[1]);
        if (refs.includes(m[1])) {
          offenders.push(`${path.relative(WEBVIEW_DIR, file)}: ${m[1]}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("--font-sans and --font-mono each resolve to a literal font stack", () => {
    const decls = new Map<string, string[]>();
    for (const file of collectSources(WEBVIEW_DIR)) {
      if (!file.endsWith(".css")) continue;
      const css = fs
        .readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "");
      for (const m of css.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+)/g)) {
        decls.set(m[1], [...(decls.get(m[1]) ?? []), m[2].trim()]);
      }
    }
    const resolves = (name: string, seen = new Set<string>()): boolean => {
      if (seen.has(name)) return false;
      seen.add(name);
      return (decls.get(name) ?? []).every((value) => {
        const ref = /^var\(\s*(--[\w-]+)\s*(?:,[^)]*)?\)$/.exec(value);
        return ref ? resolves(ref[1], new Set(seen)) : true;
      });
    };
    expect(decls.has("--font-sans")).toBe(true);
    expect(resolves("--font-sans")).toBe(true);
    expect(resolves("--font-mono")).toBe(true);
  });
});
