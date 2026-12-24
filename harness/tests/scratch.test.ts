/** @jest-environment node */
/**
 * Spec 206: `pruneScratch` clears the repo's gitignored `tmp/` scratch at
 * session start, keeping `tmp/waves/` and the wave-chain lock and pruning logs
 * of waves already marked `done`.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const { pruneScratch } = createRequire(__filename)(
  path.join(REPO, "harness/lib/scratch.js"),
) as { pruneScratch(main: string): string[] };

let root: string;

function write(rel: string, text = "x"): void {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "scratch-")));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe("pruneScratch", () => {
  it("removes scratch and done-wave logs, keeping other wave logs and the lock", () => {
    write("tmp/old.log");
    write("tmp/readme-media/big.bin");
    write("tmp/waves/done.log");
    write("tmp/waves/running.log");
    write("tmp/waves/failed.log");
    write("tmp/waves/pending.log");
    write("tmp/wave-chain.lock", "{}");
    write(
      "harness/config/waves.json",
      JSON.stringify({
        waves: [
          { id: "done", status: "done" },
          { id: "running", status: "running" },
          { id: "failed", status: "failed" },
          { id: "pending", status: "pending" },
        ],
      }),
    );

    const removed = pruneScratch(root);

    expect(fs.existsSync(path.join(root, "tmp/old.log"))).toBe(false);
    expect(fs.existsSync(path.join(root, "tmp/readme-media"))).toBe(false);
    expect(fs.existsSync(path.join(root, "tmp/wave-chain.lock"))).toBe(true);
    expect(fs.existsSync(path.join(root, "tmp/waves/done.log"))).toBe(false);
    for (const name of ["running", "failed", "pending"]) {
      expect(fs.existsSync(path.join(root, "tmp/waves", `${name}.log`))).toBe(
        true,
      );
    }
    expect(removed).toEqual(
      expect.arrayContaining(["old.log", "readme-media", "done.log"]),
    );
    expect(removed).not.toContain("waves");
    expect(removed).not.toContain("wave-chain.lock");
  });

  it("is a no-op when the checkout has no tmp/", () => {
    expect(pruneScratch(root)).toEqual([]);
  });
});
