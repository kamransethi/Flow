/**
 * Sentence embeddings with all-MiniLM-L6-v2 on onnxruntime-web's Node build
 * (wasm, no native addon; spec 165). Mean pooling over real tokens, then L2
 * normalisation, so a dot product is the cosine similarity. Runs in the
 * semantic worker (host) and in the MCP server; no `vscode`.
 */

import * as fs from "fs/promises";
import * as path from "path";
import { pathToFileURL } from "url";
// Bundlers alias this to dist/ort.node.min.js (the CJS Node build): the ESM
// build reads `import.meta.url`, which is undefined in a CJS bundle.
import * as ort from "onnxruntime-web";
import { SEMANTIC_MODEL } from "../../shared/semanticModel";
import {
  createWordPieceTokenizer,
  type WordPieceTokenizer,
  type WordPieceTokenizerJson,
} from "./semanticTokenizer";

export interface EmbedderOptions {
  /** Folder holding `tokenizer.json` and `onnx/model_quantized.onnx`. */
  modelDir: string;
  /** Folder holding `ort-wasm-simd-threaded.{mjs,wasm}`. */
  wasmDir: string;
  threads: number;
}

export interface Embedder {
  embed(texts: string[]): Promise<Float32Array[]>;
  dispose(): Promise<void>;
}

const BATCH_SIZE = 16;

async function embedBatch(
  session: ort.InferenceSession,
  tokenizer: WordPieceTokenizer,
  texts: string[],
): Promise<Float32Array[]> {
  const enc = texts.map((t) => tokenizer.encode(t, SEMANTIC_MODEL.maxTokens));
  const len = Math.max(...enc.map((e) => e.length));
  const n = enc.length;
  const ids = new BigInt64Array(n * len);
  const mask = new BigInt64Array(n * len);
  const types = new BigInt64Array(n * len);
  enc.forEach((e, i) =>
    e.forEach((id, j) => {
      ids[i * len + j] = BigInt(id);
      mask[i * len + j] = BigInt(1);
    }),
  );
  const dims = [n, len];
  const feeds: Record<string, ort.Tensor> = {
    input_ids: new ort.Tensor("int64", ids, dims),
    attention_mask: new ort.Tensor("int64", mask, dims),
  };
  if (session.inputNames.includes("token_type_ids")) {
    feeds.token_type_ids = new ort.Tensor("int64", types, dims);
  }
  const out = await session.run(feeds);
  const hidden = out[session.outputNames[0]];
  const dim = hidden.dims[2];
  const data = hidden.data as Float32Array;
  return enc.map((e, i) => {
    const v = new Float32Array(dim);
    for (let j = 0; j < e.length; j++) {
      const base = (i * len + j) * dim;
      for (let k = 0; k < dim; k++) v[k] += data[base + k];
    }
    let norm = 0;
    for (let k = 0; k < dim; k++) {
      v[k] /= e.length;
      norm += v[k] * v[k];
    }
    norm = Math.sqrt(norm) || 1;
    for (let k = 0; k < dim; k++) v[k] /= norm;
    return v;
  });
}

export async function createEmbedder(
  options: EmbedderOptions,
): Promise<Embedder> {
  ort.env.wasm.numThreads = options.threads;
  ort.env.wasm.wasmPaths = pathToFileURL(options.wasmDir).href + "/";
  const [tokenizerText, modelBytes] = await Promise.all([
    fs.readFile(path.join(options.modelDir, "tokenizer.json"), "utf8"),
    fs.readFile(path.join(options.modelDir, "onnx", "model_quantized.onnx")),
  ]);
  const tokenizer = createWordPieceTokenizer(
    JSON.parse(tokenizerText) as WordPieceTokenizerJson,
  );
  const session = await ort.InferenceSession.create(new Uint8Array(modelBytes));
  return {
    async embed(texts: string[]): Promise<Float32Array[]> {
      const vectors: Float32Array[] = [];
      for (let i = 0; i < texts.length; i += BATCH_SIZE) {
        vectors.push(
          ...(await embedBatch(
            session,
            tokenizer,
            texts.slice(i, i + BATCH_SIZE),
          )),
        );
      }
      return vectors;
    },
    async dispose(): Promise<void> {
      await session.release();
    },
  };
}
