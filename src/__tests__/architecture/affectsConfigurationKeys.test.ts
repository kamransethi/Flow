/** @jest-environment node */
/**
 * affects-configuration-key in harness/checks/lint-architecture.js: a literal key
 * passed to affectsConfiguration() must be a real setting declared in
 * package.json (or a section prefix of one). Run against fixture trees.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";

const LINT_SCRIPT = path.resolve(
  __dirname,
  "../../../harness/checks/lint-architecture.js",
);

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "lint-affects-fixture-"));
  write(
    "package.json",
    JSON.stringify({
      contributes: {
        configuration: {
          properties: {
            "app.spellCheck.enabled": { type: "boolean" },
            "app.theme": { type: "string" },
          },
        },
      },
    }),
  );
  write("src/config/extensionConfig.ts", 'export const SECTION = "app";\n');
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function write(relPath: string, content: string): void {
  const full = path.join(root, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

function lint(): { status: number | null; output: string } {
  const result = spawnSync(process.execPath, [LINT_SCRIPT], {
    encoding: "utf8",
    env: {
      ...process.env,
      LINT_ARCH_ROOT: root,
      LINT_ARCH_RULES: "affects-configuration-key",
    },
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

describe("affects-configuration-key", () => {
  it("fails on a literal key that is not a declared setting", () => {
    write(
      "src/features/a.ts",
      'e.affectsConfiguration("app.spellChek.enabled");\n',
    );
    const r = lint();
    expect(r.status).toBe(1);
    expect(r.output).toContain("app.spellChek.enabled");
  });

  it("fails on a bad key in a multi-line call", () => {
    write(
      "src/features/a.ts",
      'e.affectsConfiguration(\n  "app.gone.setting",\n);\n',
    );
    expect(lint().status).toBe(1);
  });

  it("passes declared keys, section prefixes and ${SECTION} templates", () => {
    write(
      "src/features/a.ts",
      [
        'e.affectsConfiguration("app.spellCheck.enabled");',
        'e.affectsConfiguration("app.spellCheck");',
        "e.affectsConfiguration(`${SECTION}.theme`);",
        "e.affectsConfiguration(SECTION);",
        "e.affectsConfiguration(key);",
      ].join("\n"),
    );
    expect(lint().status).toBe(0);
  });

  it("fails on a bad ${SECTION} template key", () => {
    write("src/features/a.ts", "e.affectsConfiguration(`${SECTION}.nope`);\n");
    expect(lint().status).toBe(1);
  });
});
