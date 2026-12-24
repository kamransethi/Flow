/**
 * @jest-environment node
 *
 * onnxruntime-web loads its wasm glue with a dynamic `import()` of
 * `ort-wasm-simd-threaded.mjs`, which Jest's vm sandbox rejects without
 * `--experimental-vm-modules`. So the test bundles `semanticEmbedder.ts`
 * with esbuild (as the production worker bundle is built) and runs it in a
 * `worker_threads` Worker, plain Node, the way the extension runs it.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { Worker } from "worker_threads";
import { buildSync } from "esbuild";

const ROOT = path.join(__dirname, "..", "..", "..", "..");
const MODEL_DIR = path.join(
  ROOT,
  "flow-assets",
  "models",
  "Xenova",
  "all-MiniLM-L6-v2",
);
const ORT_NODE = path.join(
  ROOT,
  "node_modules",
  "onnxruntime-web",
  "dist",
  "ort.node.min.js",
);
const WASM_DIR = path.join(ROOT, "node_modules", "onnxruntime-web", "dist");
const FIXTURES = path.join(
  ROOT,
  "src",
  "__tests__",
  "fixtures",
  "semanticModelFixtures.json",
);
const EMBEDDER = path.join(ROOT, "src", "core", "graph", "semanticEmbedder.ts");

const fixtures = JSON.parse(fs.readFileSync(FIXTURES, "utf8")) as {
  embeddings: Array<{ text: string; vector: number[] }>;
};

const WORKER_SOURCE = `
import { parentPort, workerData } from "worker_threads";
import { createEmbedder } from ${JSON.stringify(EMBEDDER)};
(async () => {
  const embedder = await createEmbedder(workerData.options);
  const out = [];
  for (const batch of workerData.batches) {
    out.push((await embedder.embed(batch)).map((v) => Array.from(v)));
  }
  await embedder.dispose();
  parentPort.postMessage({ out });
})().catch((err) => parentPort.postMessage({ error: String((err && err.stack) || err) }));
`;

jest.setTimeout(180_000);

let bundleDir = "";
let bundle = "";

function embedInWorker(batches: string[][]): Promise<number[][][]> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(bundle, {
      workerData: {
        options: { modelDir: MODEL_DIR, wasmDir: WASM_DIR, threads: 1 },
        batches,
      },
    });
    worker.once("message", (msg: { out?: number[][][]; error?: string }) => {
      void worker.terminate();
      if (msg.error || !msg.out) reject(new Error(msg.error ?? "no output"));
      else resolve(msg.out);
    });
    worker.once("error", reject);
  });
}

function dot(a: number[], b: number[]): number {
  let sum = 0;
  for (let k = 0; k < a.length; k++) sum += a[k] * b[k];
  return sum;
}

describe("createEmbedder", () => {
  let fixtureVectors: number[][] = [];
  let batched: number[][] = [];
  let single: number[][] = [];
  const many = Array.from({ length: 20 }, (_, i) => `note number ${i}`);

  beforeAll(async () => {
    bundleDir = fs.mkdtempSync(path.join(os.tmpdir(), "semantic-embedder-"));
    bundle = path.join(bundleDir, "worker.js");
    buildSync({
      stdin: { contents: WORKER_SOURCE, resolveDir: ROOT, loader: "ts" },
      bundle: true,
      platform: "node",
      format: "cjs",
      outfile: bundle,
      logLevel: "silent",
      alias: { "onnxruntime-web": ORT_NODE },
    });
    [fixtureVectors, batched, single] = await embedInWorker([
      fixtures.embeddings.map((e) => e.text),
      many,
      [many[17]],
    ]);
  });

  afterAll(() => {
    fs.rmSync(bundleDir, { recursive: true, force: true });
  });

  it("matches transformers.js feature-extraction (mean, normalize)", () => {
    expect(fixtureVectors).toHaveLength(fixtures.embeddings.length);
    fixtures.embeddings.forEach((e, i) => {
      expect(fixtureVectors[i]).toHaveLength(384);
      expect(Math.sqrt(dot(fixtureVectors[i], fixtureVectors[i]))).toBeCloseTo(
        1,
        5,
      );
      expect(dot(fixtureVectors[i], e.vector)).toBeGreaterThanOrEqual(0.9999);
    });
  });

  it("batches more than 16 texts, close to one at a time", () => {
    expect(batched).toHaveLength(20);
    // The q8 model quantises activations dynamically over the whole batch
    // tensor, so batch composition shifts a vector slightly (~0.99 cosine).
    expect(dot(single[0], batched[17])).toBeGreaterThan(0.98);
    expect(dot(batched[17], batched[3])).toBeLessThan(
      dot(single[0], batched[17]),
    );
  });
});
