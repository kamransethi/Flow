/** @jest-environment node */
/**
 * Import-cycle check: dependency-cruiser (configured by .dependency-cruiser.cjs)
 * replaces the custom Tarjan pass that used to live in lint-architecture.js.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";

const ROOT = path.resolve(__dirname, "../../..");
const BIN = path.join(
  ROOT,
  "node_modules",
  "dependency-cruiser",
  "bin",
  "dependency-cruiser.mjs",
);
const CONFIG = path.join(ROOT, ".dependency-cruiser.cjs");

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "depcruise-fixture-"));
});

afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function write(rel: string, text: string): void {
  const full = path.join(dir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, text);
}

function cruise(target: string): { status: number | null; output: string } {
  const r = spawnSync(
    process.execPath,
    [BIN, target, "--config", CONFIG, "--output-type", "err"],
    { cwd: ROOT, encoding: "utf8", env: { ...process.env, NODE_OPTIONS: "" } },
  );
  return { status: r.status, output: `${r.stdout}${r.stderr}` };
}

describe("import-cycle via dependency-cruiser", () => {
  it("fails on a two-file cycle", () => {
    write("src/a.ts", 'import { b } from "./b";\nexport const a = b;\n');
    write("src/b.ts", 'import { a } from "./a";\nexport const b = a;\n');
    const r = cruise(dir);
    expect(r.status).not.toBe(0);
    expect(r.output).toMatch(/a\.ts|cycle/i);
  });

  it("fails on a type-only cycle", () => {
    write("src/a.ts", 'import type { B } from "./b";\nexport type A = B;\n');
    write("src/b.ts", 'import type { A } from "./a";\nexport type B = A;\n');
    expect(cruise(dir).status).not.toBe(0);
  });

  it("passes on an acyclic tree and on the real source tree", () => {
    write("src/a.ts", 'import { b } from "./b";\nexport const a = b;\n');
    write("src/b.ts", "export const b = 1;\n");
    expect(cruise(dir).status).toBe(0);
    expect(cruise(path.join(ROOT, "src")).status).toBe(0);
  });
});
