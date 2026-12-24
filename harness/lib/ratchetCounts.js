"use strict";
/**
 * Pure source-text counters behind the spec 145 shrink-only ratchets (ADR
 * 0052). `harness/checks/lint-architecture.js` uses them to compare a file against
 * its baseline in `harness/checks/baselines/architecture-baseline.json`; keeping them here
 * lets the baseline be regenerated with the exact same counting.
 *
 * Comment lines (`//`, `/*`, ` *`) are skipped, so a ban described in a
 * comment does not count as a violation.
 */

/** Source with whole comment lines blanked (line numbers preserved). */
function stripCommentLines(src) {
  return src
    .split("\n")
    .map((line) => {
      const t = line.trim();
      return t.startsWith("//") || t.startsWith("*") || t.startsWith("/*")
        ? ""
        : line;
    })
    .join("\n");
}

function countMatches(src, re) {
  return (stripCommentLines(src).match(re) ?? []).length;
}

/** Raw `.postMessage(` calls (host `webview.postMessage`, webview `vscode.postMessage`). */
const RAW_POST_MESSAGE_RE = /\.postMessage\s*\(/g;

/** A message object with a string-literal `type` passed straight to a send. */
const LITERAL_MESSAGE_TYPE_RE = /\.postMessage\s*\(\s*\{\s*type\s*:\s*["'`]/g;

/** `vscode.window.show{Information,Warning,Error}Message`. */
const SHOW_MESSAGE_RE =
  /\bwindow\s*\.\s*show(?:Information|Warning|Error)Message\b/g;

const OUTPUT_CHANNEL_RE = /\bcreateOutputChannel\s*\(/g;

/**
 * `no-console` and `@typescript-eslint/no-explicit-any` are counted by ESLint
 * itself, so the ceiling lint:arch holds a baselined file to is exactly the
 * number of reports ESLint would raise with the exemption removed (every
 * `any` form: generic arguments, unions, intersections, parameters).
 */
let linter = null;
function eslintRuleCount(src, rule, file) {
  if (!linter) {
    const { Linter } = require("eslint");
    linter = new Linter({ configType: "flat" });
  }
  const config = [
    {
      files: ["**/*.ts", "**/*.tsx"],
      languageOptions: {
        parser: require("@typescript-eslint/parser"),
      },
      plugins: {
        "@typescript-eslint": require("@typescript-eslint/eslint-plugin"),
      },
      rules: { [rule]: "error" },
    },
  ];
  const messages = linter.verify(src, config, {
    filename: file.endsWith(".tsx") ? "ratchet.tsx" : "ratchet.ts",
  });
  const fatal = messages.find((m) => m.fatal);
  if (fatal) throw new Error(`ratchet count could not parse: ${fatal.message}`);
  return messages.filter((m) => m.ruleId === rule).length;
}

/** An `import`/`export … from` or `require()` of child_process. */
const CHILD_PROCESS_RE =
  /(?:from\s+|require\s*\(\s*|import\s*\(\s*|import\s+)["'](?:node:)?child_process["']/;

/**
 * Line count as ESLint `max-lines` sees it with blank lines and comments
 * counted: a trailing newline does not open a final, empty line.
 */
function eslintLineCount(src) {
  const lines = src.split(/\r\n|\r|\n/);
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  return lines.length;
}

module.exports = {
  countRawPostMessages: (src) => countMatches(src, RAW_POST_MESSAGE_RE),
  countLiteralMessageTypes: (src) => countMatches(src, LITERAL_MESSAGE_TYPE_RE),
  countShowMessages: (src) => countMatches(src, SHOW_MESSAGE_RE),
  countOutputChannels: (src) => countMatches(src, OUTPUT_CHANNEL_RE),
  /** `file` (its extension) picks TS or TSX parsing. */
  countConsoleCalls: (src, file = "x.ts") =>
    eslintRuleCount(src, "no-console", file),
  countExplicitAny: (src, file = "x.ts") =>
    eslintRuleCount(src, "@typescript-eslint/no-explicit-any", file),
  importsChildProcess: (src) => CHILD_PROCESS_RE.test(stripCommentLines(src)),
  eslintLineCount,
};
