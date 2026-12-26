/** @jest-environment node */
/**
 * Real-process concurrency proof: 4 Node children contend for one queue; their
 * acquisition intervals never overlap and they acquire in FIFO ticket order.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawn } from "child_process";

const REPO = path.resolve(__dirname, "../..");
const WORKER = path.join(REPO, "harness/tests/helpers/queueWorker.js");

async function waitFor(
  predicate: () => boolean,
  label: string,
  timeoutMs = 5000,
): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs)
      throw new Error(`Timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function runWorker(
  queueDir: string,
  id: string,
  resultFile: string,
  holdMs: number,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [WORKER, queueDir, id, resultFile, String(holdMs)],
      { stdio: "ignore" },
    );
    child.once("error", reject);
    child.once("exit", (code) => resolve(code ?? 1));
  });
}

describe("lifecycle queue real-process concurrency", () => {
  jest.setTimeout(20000);
  it("serialises 4 children with FIFO acquisition and no overlap", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "queue-process-"));
    try {
      const queueDir = path.join(root, "queue");
      const resultDir = path.join(root, "results");
      fs.mkdirSync(resultDir, { recursive: true });
      const ids = ["w1", "w2", "w3", "w4"];
      const resultFiles = ids.map((id) => path.join(resultDir, `${id}.json`));
      const exits: Promise<number>[] = [];
      const ticketCount = () => {
        const dir = path.join(queueDir, "tickets");
        return fs.existsSync(dir)
          ? fs.readdirSync(dir).filter((n) => n.endsWith(".json")).length
          : 0;
      };

      // Start each later child once the previous ticket exists so FIFO order
      // is unambiguous while all four overlap.
      exits.push(runWorker(queueDir, ids[0], resultFiles[0], 1200));
      await waitFor(() => ticketCount() >= 1, "w1 ticket");
      exits.push(runWorker(queueDir, ids[1], resultFiles[1], 80));
      await waitFor(() => ticketCount() >= 2, "w2 ticket");
      exits.push(runWorker(queueDir, ids[2], resultFiles[2], 80));
      await waitFor(() => ticketCount() >= 3, "w3 ticket");
      exits.push(runWorker(queueDir, ids[3], resultFiles[3], 80));
      await waitFor(() => ticketCount() >= 4, "w4 ticket");

      const codes = await Promise.all(exits);
      expect(codes).toEqual([0, 0, 0, 0]);

      const results = resultFiles.map((file) =>
        JSON.parse(fs.readFileSync(file, "utf8")),
      ) as Array<{
        id: string;
        acquiredAt: number;
        startedAt: number;
        endedAt: number;
        waitedMs: number;
      }>;
      const byAcquisition = [...results].sort(
        (a, b) => a.acquiredAt - b.acquiredAt,
      );
      expect(byAcquisition.map((r) => r.id)).toEqual(ids);
      let maxConcurrent = 0;
      let active = 0;
      const edges = results
        .flatMap((r) => [
          { at: r.startedAt, delta: 1 },
          { at: r.endedAt, delta: -1 },
        ])
        .sort((a, b) => a.at - b.at || a.delta - b.delta);
      for (const edge of edges) {
        active += edge.delta;
        maxConcurrent = Math.max(maxConcurrent, active);
      }
      expect(maxConcurrent).toBe(1);
      for (let i = 1; i < byAcquisition.length; i++) {
        expect(byAcquisition[i].startedAt).toBeGreaterThanOrEqual(
          byAcquisition[i - 1].endedAt,
        );
        expect(byAcquisition[i].waitedMs).toBeGreaterThan(0);
      }
      expect(fs.existsSync(path.join(queueDir, "owner.lock"))).toBe(false);
      expect(ticketCount()).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
