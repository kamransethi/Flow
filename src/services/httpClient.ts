/**
 * Minimal HTTPS GET with redirects, a size cap and retry, shared by
 * downloads such as the semantic search model. Injected as `HttpGet` so
 * tests never touch the network.
 */

import * as http from "http";
import * as https from "https";

export interface HttpResponse {
  status: number;
  body: Buffer;
}

export interface HttpGetOptions {
  timeoutMs?: number;
  /** Bytes received so far and the `content-length` total (0 when absent). */
  onProgress?: (received: number, total: number) => void;
}

export type HttpGet = (
  url: string,
  options?: HttpGetOptions,
) => Promise<HttpResponse>;

const DEFAULT_TIMEOUT_MS = 60_000;
const MAX_REDIRECTS = 5;
const MAX_BYTES = 256 * 1024 * 1024;

export const nodeHttpGet: HttpGet = (url, options = {}) =>
  getFollowingRedirects(url, options, MAX_REDIRECTS);

function getFollowingRedirects(
  url: string,
  options: HttpGetOptions,
  redirectsLeft: number,
): Promise<HttpResponse> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const isHttps = target.protocol === "https:";
    const requestOptions: https.RequestOptions = {
      method: "GET",
      timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    };
    const req = (isHttps ? https : http).request(
      target,
      requestOptions,
      (res) => {
        const status = res.statusCode ?? 0;
        const location = res.headers.location;
        if (status >= 300 && status < 400 && location) {
          res.resume();
          if (redirectsLeft <= 0) {
            reject(new Error(`Too many redirects from ${url}`));
            return;
          }
          resolve(
            getFollowingRedirects(
              new URL(location, target).toString(),
              options,
              redirectsLeft - 1,
            ),
          );
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        const total = Number(res.headers["content-length"]) || 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BYTES) {
            req.destroy(new Error(`Response from ${url} is too large`));
            return;
          }
          chunks.push(chunk);
          options.onProgress?.(size, total);
        });
        res.on("end", () => resolve({ status, body: Buffer.concat(chunks) }));
        res.on("error", reject);
      },
    );
    req.on("timeout", () =>
      req.destroy(new Error(`Timed out after ${requestOptions.timeout} ms`)),
    );
    req.on("error", reject);
    req.end();
  });
}

export interface RetryOptions {
  attempts?: number;
  delayMs?: number;
  onAttemptFailed?: (attempt: number, error: string) => void;
  sleep?: (ms: number) => Promise<void>;
}

/** Up to three attempts, 5 s apart; a non-2xx status is a failure and 404 is not retried. */
export async function getWithRetry(
  httpGet: HttpGet,
  url: string,
  options: HttpGetOptions = {},
  retry: RetryOptions = {},
): Promise<HttpResponse> {
  const attempts = retry.attempts ?? 3;
  const sleep =
    retry.sleep ??
    ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let lastError = "";
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await httpGet(url, options);
      if (res.status >= 200 && res.status < 300) return res;
      lastError = `HTTP ${res.status} from ${url}`;
      if (res.status === 404) break;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    retry.onAttemptFailed?.(i, lastError);
    if (i < attempts) await sleep(retry.delayMs ?? 5000);
  }
  throw new Error(lastError);
}
