/**
 * Spec 235 Phase 0 evidence — knowledge-graph / wikilink indexing benchmark.
 * Bundled with esbuild (platform node) and run against generated vaults.
 * Measures the same GraphDatabase + indexVaultFiles path the extension host
 * uses for fullIndex(), plus the wikilink background scan path
 * (indexDocumentContent per file + resolveLinks + saveNow), and event-loop
 * stall during indexing.
 */
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { GraphDatabase } from "../../../../src/core/graph/database";
import { indexVaultFiles } from "../../../../src/core/graph/vaultIndexer";
import { indexDocumentContent } from "../../../../src/core/graph/indexer";

const NOTE_LINKS = (i: number, n: number) => {
  const a = (i + 7) % n;
  const b = (i + 31) % n;
  return [
    `# Note ${i}`,
    "",
    `Some body text for note ${i}. Paragraph one.`,
    "",
    `Links to [[Note ${a}]] and [[Note ${b}|alias]] and [md](../note-${b}.md).`,
    "",
    "```js",
    "const x = 1;",
    "```",
    "",
    `tags: [tag${i % 10}]`,
    "",
  ].join("\n");
};

function makeVault(root: string, n: number) {
  fs.mkdirSync(root, { recursive: true });
  for (let i = 0; i < n; i++) {
    fs.writeFileSync(path.join(root, `note-${i}.md`), NOTE_LINKS(i, n));
  }
}

function heapMb() {
  const m = process.memoryUsage();
  return {
    rssMb: +(m.rss / 1048576).toFixed(1),
    heapUsedMb: +(m.heapUsed / 1048576).toFixed(1),
  };
}

async function runOne(n: number) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), `flow-spike235-${n}-`));
  makeVault(root, n);
  const storageRoot = fs.mkdtempSync(
    path.join(os.tmpdir(), `flow-spike235-store-`),
  );

  const db = new GraphDatabase({ storageRoot });
  const openStart = performance.now();
  await db.open(root);
  const openMs = performance.now() - openStart;

  const files = fs
    .readdirSync(root)
    .filter((f) => f.endsWith(".md"))
    .map((f) => ({ relPath: f, fsPath: path.join(root, f) }));

  // Event-loop lag sampling (proxy for typing/UI responsiveness in the host).
  const lags: number[] = [];
  let lagStart = performance.now();
  const lagTimer = setInterval(() => {
    const now = performance.now();
    lags.push(now - lagStart - 5);
    lagStart = now;
  }, 5);

  const cpu0 = process.cpuUsage();
  const t0 = performance.now();
  await indexVaultFiles(db, root, files, {
    force: true,
    includeProperties: true,
    yieldBetweenFiles: true,
  });
  const kgMs = performance.now() - t0;
  const cpuKg = process.cpuUsage(cpu0);
  db.saveNow();
  const saveKgStart = performance.now();
  // saveNow is async-ish write; measure disk size instead of exact flush time
  const saveMs = performance.now() - saveKgStart;

  // Wikilink background path: fresh DB, per-file indexDocumentContent + resolve + save.
  const db2 = new GraphDatabase({ storageRoot: storageRoot + "-wl" });
  await db2.open(root);
  const wlStart = performance.now();
  const cpuW0 = process.cpuUsage();
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const content = await fs.promises.readFile(f.fsPath, "utf-8");
    const hash = (await import("crypto"))
      .createHash("sha256")
      .update(content)
      .digest("hex");
    indexDocumentContent(db2, f.relPath, content, hash, false);
    if (i % 50 === 49) await new Promise((r) => setImmediate(r));
  }
  db2.resolveLinks();
  db2.saveNow();
  const wikilinkMs = performance.now() - wlStart;
  const cpuWl = process.cpuUsage(cpuW0);
  clearInterval(lagTimer);

  // Warm re-index (no changes): hash/unchanged skip path.
  const warmStart = performance.now();
  await indexVaultFiles(db, root, files, {
    force: false,
    includeProperties: true,
    yieldBetweenFiles: true,
  });
  const warmMs = performance.now() - warmStart;

  const sorted = [...lags].sort((a, b) => a - b);
  const p = (pct: number) =>
    sorted.length
      ? +sorted[
          Math.min(sorted.length - 1, Math.floor(sorted.length * pct))
        ].toFixed(1)
      : 0;

  const graphJsonBytes = (() => {
    try {
      const filesInStore = fs.readdirSync(storageRoot, {
        recursive: true,
      }) as string[];
      return filesInStore
        .filter((f) => String(f).endsWith(".json"))
        .reduce(
          (sum, f) => sum + fs.statSync(path.join(storageRoot, String(f))).size,
          0,
        );
    } catch {
      return null;
    }
  })();

  const result = {
    notes: n,
    openMs: +openMs.toFixed(1),
    kgFullIndexMs: +kgMs.toFixed(1),
    kgCpuUserMs: +(cpuKg.user / 1000).toFixed(1),
    kgCpuSystemMs: +(cpuKg.system / 1000).toFixed(1),
    wikilinkIndexMs: +wikilinkMs.toFixed(1),
    wikilinkCpuUserMs: +(cpuWl.user / 1000).toFixed(1),
    wikilinkCpuSystemMs: +(cpuWl.system / 1000).toFixed(1),
    warmReindexMs: +warmMs.toFixed(1),
    eventLoopLagSamples: lags.length,
    eventLoopLagMedianMs: p(0.5),
    eventLoopLagP95Ms: p(0.95),
    eventLoopLagMaxMs: +Math.max(0, ...sorted).toFixed(1),
    persistenceBytes: graphJsonBytes,
    saveMs: +saveMs.toFixed(2),
    heap: heapMb(),
  };
  db.close();
  db2.close();
  try {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(storageRoot, { recursive: true, force: true });
    fs.rmSync(storageRoot + "-wl", { recursive: true, force: true });
  } catch {
    // temp cleanup best effort
  }
  return result;
}

(async () => {
  const sizes = (process.argv[2] || "1000,10000").split(",").map(Number);
  const results = [];
  for (const n of sizes) results.push(await runOne(n));
  console.log(
    JSON.stringify(
      { node: process.version, platform: process.platform, results },
      null,
      2,
    ),
  );
})();
