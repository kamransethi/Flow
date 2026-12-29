/** @jest-environment node */
/**
 * No "Bundled install" wording (copy must not claim vendored tools are bundled)
 * and no developer-specific default path in shipped source or manifest strings.
 * Also keeps removed employer and example billing copy out of tracked text.
 */
import { execFileSync } from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

const root = path.resolve(__dirname, "../../..");

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "__tests__" || e.name === "__mocks__") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
}

const files = [
  ...walk(path.join(root, "src")),
  path.join(root, "package.nls.json"),
];

function filesMatching(re: RegExp): string[] {
  return files
    .filter((f) => re.test(fs.readFileSync(f, "utf8")))
    .map((f) => path.relative(root, f));
}

// Employer name and example billing wording are split in source so the guard
// does not reintroduce them.
const BANNED = new RegExp(
  ["\\b" + "pay" + "ments?" + "\\b", "\\b" + "R" + "B" + "C" + "\\b"].join("|"),
  "i",
);
// Generic or third-party occurrences that are intentionally kept.
const ALLOWED = new Map<string, string>([
  ["LICENSE.md", "AGPL-3.0 licence text (statutory wording)"],
  [
    "flow-assets/models/Xenova/all-MiniLM-L6-v2/tokenizer.json",
    "third-party model vocabulary",
  ],
  [
    "src/webview/spreadsheet-panel/formulaAutocomplete.ts",
    "spreadsheet PMT function description",
  ],
]);
const SKIPPED = new Set(["package-lock.json"]);
const BINARY =
  /\.(png|jpe?g|gif|webp|ico|woff2?|ttf|otf|onnx|wasm|vsix|zip|mp4|webm|pdf|docx|xlsx|pptx)$/i;
const TEXT =
  /\.(md|markdown|txt|json|jsonc|ts|tsx|js|mjs|cjs|mts|css|html|htm|vue|yml|yaml|xml|svg|toml|sh|ps1|py|bat|cmd|tsv|bpmn|dmn|form|excalidraw|ofk|registry|csv|ironcalc|gitattributes|gitignore|gitkeep|ignore|vscodeignore)$/i;

function shouldScan(rel: string): boolean {
  if (SKIPPED.has(rel) || ALLOWED.has(rel)) return false;
  if (BINARY.test(rel)) return false;
  if (TEXT.test(rel)) return true;
  return (
    rel === "harness/githooks/pre-commit" || rel === "harness/githooks/pre-push"
  );
}

function scanFiles(base: string, paths: string[]): string[] {
  const hits: string[] = [];
  for (const rel of paths) {
    if (!shouldScan(rel)) continue;
    const abs = path.join(base, rel);
    if (!fs.existsSync(abs)) continue;
    if (BANNED.test(fs.readFileSync(abs, "utf8"))) hits.push(rel);
  }
  return hits;
}

function trackedFiles(): string[] {
  return execFileSync("git", ["ls-files", "-z"], {
    cwd: root,
    encoding: "utf8",
  })
    .split("\0")
    .filter(Boolean);
}

describe("copy guards", () => {
  it('has no "bundled install" wording', () => {
    expect(filesMatching(/bundled install/i)).toEqual([]);
  });

  it("has no developer-specific default path", () => {
    expect(filesMatching(/(?:\/Users|\/home)\/\d{6,}\//)).toEqual([]);
  });

  it("has no removed employer or example billing terms in tracked text", () => {
    expect(scanFiles(root, trackedFiles())).toEqual([]);
  });

  it("fails on a tracked text violation and skips binaries", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-copy-guard-"));
    try {
      fs.writeFileSync(
        path.join(dir, "bad.ts"),
        'const label = "' + "Pay" + "ments" + '";\n',
      );
      fs.writeFileSync(
        path.join(dir, "bad2.md"),
        "Old " + "R" + "B" + "C" + " notes\n",
      );
      fs.writeFileSync(path.join(dir, "image.png"), "ignored");
      expect(scanFiles(dir, ["bad.ts", "bad2.md", "image.png"])).toEqual([
        "bad.ts",
        "bad2.md",
      ]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
