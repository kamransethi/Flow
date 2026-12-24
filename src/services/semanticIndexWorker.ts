/**
 * Worker thread entry for semantic embeddings (spec 165 part B), bundled to
 * dist/semantic-worker.js. Runs onnxruntime-web off the extension host's
 * main thread. The host client lives in semanticIndex.ts and imports only the
 * message types from here.
 */

import { parentPort } from "worker_threads";
import { createEmbedder, type Embedder } from "../core/graph/semanticEmbedder";

export type SemanticWorkerRequest =
  | { type: "init"; modelDir: string; wasmDir: string; threads: number }
  | { type: "embed"; id: number; texts: string[] };

export type SemanticWorkerResponse =
  | { type: "ready" }
  | { type: "vectors"; id: number; dims: number; buffer: ArrayBuffer }
  | { type: "error"; id?: number; message: string };

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

const port = parentPort;
if (port) {
  let embedder: Promise<Embedder> | undefined;
  const reply = (msg: SemanticWorkerResponse, transfer?: ArrayBuffer[]) =>
    port.postMessage(msg, transfer);

  port.on("message", (msg: SemanticWorkerRequest) => {
    if (msg.type === "init") {
      embedder = createEmbedder({
        modelDir: msg.modelDir,
        wasmDir: msg.wasmDir,
        threads: msg.threads,
      });
      embedder.then(
        () => reply({ type: "ready" }),
        (err: unknown) => reply({ type: "error", message: errorMessage(err) }),
      );
      return;
    }
    const pending = embedder;
    if (!pending) {
      reply({ type: "error", id: msg.id, message: "Worker not initialised" });
      return;
    }
    pending
      .then((e) => e.embed(msg.texts))
      .then((vectors) => {
        const dims = vectors[0]?.length ?? 0;
        const out = new Float32Array(vectors.length * dims);
        vectors.forEach((v, i) => out.set(v, i * dims));
        reply({ type: "vectors", id: msg.id, dims, buffer: out.buffer }, [
          out.buffer,
        ]);
      })
      .catch((err: unknown) =>
        reply({ type: "error", id: msg.id, message: errorMessage(err) }),
      );
  });
}
