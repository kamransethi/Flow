/**
 * Spec 235 P0 browser proofs: Mermaid on-demand injection reuses the page CSP
 * nonce under a strict webview-shaped CSP, and a build-versioned stable URL
 * lets Chromium reuse its HTTP cache while a timestamped URL re-fetches.
 */
import { test, expect } from "@playwright/test";
import * as http from "http";
import * as fs from "fs";
import * as path from "path";

const MERMAID = path.resolve(__dirname, "../../../dist/mermaid.min.js");
const NONCE = "spec235nonce";

interface ServerLog {
  path: string;
  query: string;
}

async function withServer(
  fn: (base: string, requests: ServerLog[]) => Promise<void>,
): Promise<void> {
  const requests: ServerLog[] = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    requests.push({ path: url.pathname, query: url.search });
    if (url.pathname === "/mermaid.min.js") {
      if (!fs.existsSync(MERMAID)) {
        res.writeHead(404);
        res.end("dist/mermaid.min.js missing");
        return;
      }
      res.writeHead(200, {
        "Content-Type": "text/javascript",
        "Cache-Control": "public, max-age=31536000, immutable",
      });
      fs.createReadStream(MERMAID).pipe(res);
      return;
    }
    if (url.pathname === "/asset.js") {
      res.writeHead(200, {
        "Content-Type": "text/javascript",
        "Cache-Control": "public, max-age=31536000, immutable",
      });
      res.end("window.__assetLoaded = (window.__assetLoaded || 0) + 1;");
      return;
    }
    if (url.pathname === "/relay" || url.pathname === "/cache") {
      const csp =
        `default-src 'none'; style-src 'self' 'unsafe-inline'; ` +
        `script-src 'nonce-${NONCE}'; img-src 'self' data: blob:; font-src 'self' data:;`;
      const html =
        url.pathname === "/relay"
          ? `<!doctype html><html><head><script nonce="${NONCE}">
window.__violations = [];
window.addEventListener("securitypolicyviolation", (e) => window.__violations.push(e.violatedDirective));
window.__injectMermaid = () => new Promise((resolve, reject) => {
  const s = document.createElement("script");
  s.src = "/mermaid.min.js";
  s.nonce = "${NONCE}";
  s.onload = () => resolve(typeof window.mermaid !== "undefined");
  s.onerror = () => reject(new Error("load failed"));
  document.head.appendChild(s);
});
</script></head><body></body></html>`
          : `<!doctype html><html><head><script nonce="${NONCE}" src="/asset.js?v=${url.searchParams.get("ver") ?? "stable"}"></script></head><body></body></html>`;
      res.writeHead(200, {
        "Content-Type": "text/html",
        "Content-Security-Policy": csp,
      });
      res.end(html);
      return;
    }
    res.writeHead(404);
    res.end("not found");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
  try {
    await fn(base, requests);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test("@smoke Mermaid is injected on request under a strict nonce CSP", async ({
  page,
}) => {
  test.skip(!fs.existsSync(MERMAID), "dist/mermaid.min.js not built");
  await withServer(async (base, requests) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${base}/relay`);
    expect(requests.some((r) => r.path === "/mermaid.min.js")).toBe(false);
    expect(await page.evaluate(() => typeof window.mermaid)).toBe("undefined");

    const loaded = await page.evaluate(async () => {
      const inject = (
        window as unknown as { __injectMermaid: () => Promise<boolean> }
      ).__injectMermaid;
      return inject();
    });
    expect(loaded).toBe(true);
    const result = await page.evaluate(async () => {
      const api = (
        window as unknown as {
          mermaid: {
            initialize: (options: unknown) => void;
            render: (id: string, source: string) => Promise<{ svg: string }>;
          };
        }
      ).mermaid;
      api.initialize({ startOnLoad: false, securityLevel: "strict" });
      const out = await api.render("csp-probe", "flowchart LR\n  A-->B");
      return {
        svg: out.svg.includes("<svg"),
        violations: (window as unknown as { __violations: string[] })
          .__violations,
      };
    });
    expect(result.svg).toBe(true);
    expect(result.violations).toEqual([]);
    expect(errors).toEqual([]);
    expect(requests.filter((r) => r.path === "/mermaid.min.js")).toHaveLength(
      1,
    );
  });
});

test("@smoke stable asset URL is served from cache on reload; a new query refetches", async ({
  page,
}) => {
  await withServer(async (base, requests) => {
    const assetRequests = () =>
      requests.filter((r) => r.path === "/asset.js").length;

    await page.goto(`${base}/cache?ver=build235`);
    expect(
      await page.evaluate(
        () => (window as unknown as { __assetLoaded?: number }).__assetLoaded,
      ),
    ).toBe(1);
    expect(assetRequests()).toBe(1);
    await page.reload();
    expect(assetRequests()).toBe(1);

    await page.goto(`${base}/cache?ver=${Date.now()}`);
    await page.goto(`${base}/cache?ver=${Date.now() + 1}`);
    expect(assetRequests()).toBe(3);
  });
});
