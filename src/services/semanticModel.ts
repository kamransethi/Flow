/**
 * Fetches the semantic search model (spec 165 part B) into the Flow home:
 * `<flow home>/models/<id>/<revision>/`. Every file is checked against its
 * SHA-256 in `SEMANTIC_MODEL.files`; a present, matching file is kept. A dev
 * checkout copies from `flow-assets/models/` instead of downloading.
 */

import * as fs from "fs";
import * as path from "path";
import { SEMANTIC_MODEL } from "../shared/semanticModel";
import { semanticModelDir } from "../core/graph/semanticStore";
import { getWithRetry, nodeHttpGet, type HttpGet } from "./httpClient";
import { sha256Hex } from "./sha256";

export interface SemanticModelSpec {
  id: string;
  baseUrl: string;
  /** Pinned revision for hosts that address files by commit, e.g. Hugging Face. */
  revision?: string;
  /** Relative path → SHA-256. */
  files: Readonly<Record<string, string>>;
}

export interface EnsureModelOptions {
  http?: HttpGet;
  /** Extension root; `<root>/flow-assets/models/<id>/` is used when present. */
  extensionPath?: string;
  onProgress?: (downloaded: number, total: number) => void;
  signal?: AbortSignal;
  /** Tests only: another model and target folder. */
  model?: SemanticModelSpec;
  targetDir?: string;
}

const DOWNLOAD_TIMEOUT_MS = 600_000;

function fileMatches(file: string, hash: string): boolean {
  try {
    return sha256Hex(fs.readFileSync(file)) === hash;
  } catch {
    return false;
  }
}

function writeVerified(
  dest: string,
  relPath: string,
  data: Buffer,
  hash: string,
): void {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const temp = `${dest}.${process.pid}.tmp`;
  fs.writeFileSync(temp, data);
  if (sha256Hex(data) !== hash) {
    fs.rmSync(temp, { force: true });
    throw new Error(`Semantic model file ${relPath} failed its SHA-256 check`);
  }
  fs.renameSync(temp, dest);
}

/** Makes sure every model file is present and verified; returns the model folder. */
export async function ensureModel(
  options: EnsureModelOptions = {},
): Promise<string> {
  const model = options.model ?? SEMANTIC_MODEL;
  const dir = options.targetDir ?? semanticModelDir();
  const missing = Object.entries(model.files).filter(
    ([rel, hash]) => !fileMatches(path.join(dir, rel), hash),
  );
  if (missing.length === 0) return dir;

  const devDir = options.extensionPath
    ? path.join(options.extensionPath, "flow-assets", "models", model.id)
    : undefined;
  const http = options.http ?? nodeHttpGet;
  const totals = new Map<string, number>();
  const received = new Map<string, number>();
  const report = () => {
    let done = 0;
    let total = 0;
    for (const v of received.values()) done += v;
    for (const v of totals.values()) total += v;
    options.onProgress?.(done, total);
  };

  for (const [rel, hash] of missing) {
    if (options.signal?.aborted) throw new Error("Model download cancelled");
    const dest = path.join(dir, rel);
    if (devDir && fs.existsSync(devDir)) {
      writeVerified(dest, rel, fs.readFileSync(path.join(devDir, rel)), hash);
      continue;
    }
    const ref = model.revision ? `resolve/${model.revision}/` : "";
    const url = `${model.baseUrl}${model.id}/${ref}${rel}`;
    const res = await getWithRetry(http, url, {
      timeoutMs: DOWNLOAD_TIMEOUT_MS,
      onProgress: (got, total) => {
        received.set(rel, got);
        if (total > 0) totals.set(rel, total);
        report();
      },
    });
    received.set(rel, res.body.length);
    if (!totals.has(rel)) totals.set(rel, res.body.length);
    report();
    writeVerified(dest, rel, res.body, hash);
  }
  return dir;
}
