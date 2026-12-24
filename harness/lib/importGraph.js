"use strict";

/**
 * harness/lib/importGraph.js
 *
 * Minimal, dependency-free import resolution for harness/checks/lint-architecture.js.
 * Unlike a bare `import … from` regex it also sees `export … from` re-exports
 * (which is how barrels pull in modules), dynamic `import()` and `require()`,
 * records whether an import is type-only, and resolves relative specifiers to
 * real source files.
 */

const fs = require("fs");
const path = require("path");

const SOURCE_EXTS = [".ts", ".tsx", ".js", ".mjs", ".cjs"];

const IMPORT_RE =
  /(?:import|export)\s+(type\s+)?(?:[^'";]*?\sfrom\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)/g;

/**
 * Every import-like reference in `filePath`.
 * @returns {{ spec: string, typeOnly: boolean }[]}
 */
function parseImports(filePath) {
  const content = fs.readFileSync(filePath, "utf8");
  const out = [];
  let m;
  IMPORT_RE.lastIndex = 0;
  while ((m = IMPORT_RE.exec(content)) !== null) {
    const spec = m[2] || m[3] || m[4];
    out.push({ spec, typeOnly: Boolean(m[1]) });
  }
  return out;
}

/** Resolve a relative specifier to an existing source file, or null. */
function resolveRelative(fromFile, spec) {
  if (!spec.startsWith(".")) return null;
  const base = path.resolve(path.dirname(fromFile), spec);
  const candidates = [
    base,
    ...SOURCE_EXTS.map((e) => base + e),
    ...SOURCE_EXTS.map((e) => path.join(base, "index" + e)),
  ];
  if (base.endsWith(".js")) {
    candidates.push(base.slice(0, -3) + ".ts", base.slice(0, -3) + ".tsx");
  }
  for (const c of candidates) {
    try {
      if (fs.statSync(c).isFile()) return c;
    } catch {
      // not this candidate
    }
  }
  return null;
}

/**
 * Resolved project-internal imports of `filePath`.
 * @returns {{ spec: string, typeOnly: boolean, target: string }[]}
 */
function resolvedImports(filePath) {
  const out = [];
  for (const imp of parseImports(filePath)) {
    const target = resolveRelative(filePath, imp.spec);
    if (target && target !== filePath) out.push({ ...imp, target });
  }
  return out;
}

module.exports = {
  parseImports,
  resolveRelative,
  resolvedImports,
  SOURCE_EXTS,
};
