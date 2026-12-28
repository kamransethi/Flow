#!/usr/bin/env node
/**
 * Spec 235 Phase 0 evidence — Mermaid on-demand prototype and cache-bust test.
 * Serves the real release dist assets under a webviewShell-shaped CSP and
 * drives system Chrome with Playwright. Writes mermaid-prototype.json.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../../..");
const OUT = path.resolve(__dirname, "../mermaid-prototype.json");
const DIST = path.join(ROOT, "dist");

const WEBVIEW_JS = fs.statSync(path.join(DIST, "webview.js")).size;
const WEBVIEW_CSS = fs.statSync(path.join(DIST, "webview.css")).size;
const MERMAID_JS = fs.statSync(path.join(DIST, "mermaid.min.js")).size;
const NONCE = "spike235nonce";

const requests = [];
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  const record = { path: url.pathname, query: url.search, at: Date.now() };
  requests.push(record);
  if (url.pathname.startsWith("/dist/")) {
    const file = path.join(DIST, path.basename(url.pathname));
    if (!fs.existsSync(file)) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    const ext = path.extname(file);
    const type = ext === ".js" ? "text/javascript" : ext === ".css" ? "text/css" : "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": type,
      "Cache-Control": "public, max-age=31536000, immutable",
    });
    fs.createReadStream(file).pipe(res);
    return;
  }
  if (url.pathname === "/before") {
    res.writeHead(200, { "Content-Type": "text/html", "Content-Security-Policy": csp() });
    res.end(pageHtml({ mermaidTag: true, version: "before", injectOnDemand: false, cacheBust: "date-now" }));
    return;
  }
  if (url.pathname === "/after-plain") {
    res.writeHead(200, { "Content-Type": "text/html", "Content-Security-Policy": csp() });
    res.end(pageHtml({ mermaidTag: false, version: "plain", injectOnDemand: false, cacheBust: "build" }));
    return;
  }
  if (url.pathname === "/after-mermaid") {
    res.writeHead(200, { "Content-Type": "text/html", "Content-Security-Policy": csp() });
    res.end(pageHtml({ mermaidTag: true, version: "mermaid", injectOnDemand: false, cacheBust: "build" }));
    return;
  }
  if (url.pathname === "/after-relay") {
    res.writeHead(200, { "Content-Type": "text/html", "Content-Security-Policy": csp() });
    res.end(pageHtml({ mermaidTag: false, version: "relay", injectOnDemand: true, cacheBust: "build" }));
    return;
  }
  if (url.pathname === "/cache-stable" || url.pathname === "/cache-bust") {
    res.writeHead(200, { "Content-Type": "text/html", "Content-Security-Policy": csp() });
    res.end(
      pageHtml({
        mermaidTag: false,
        version: "cache",
        injectOnDemand: false,
        cacheBust: url.pathname === "/cache-bust" ? "date-now" : "build",
      }),
    );
    return;
  }
  res.writeHead(404);
  res.end("not found");
});

function csp() {
  return `default-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'nonce-${NONCE}'; img-src 'self' data: blob:; font-src 'self' data:;`;
}

function pageHtml({ mermaidTag, version, injectOnDemand, cacheBust }) {
  const now = Date.now();
  const versionToken = cacheBust === "date-now" ? `v=${now}` : `v=spike235-build`;
  const webviewSrc = `/dist/webview.js?${versionToken}`;
  const cssSrc = `/dist/webview.css?${versionToken}`;
  const mermaidTagHtml = mermaidTag
    ? `<script nonce="${NONCE}" src="/dist/mermaid.min.js"></script>`
    : "";
  return `<!doctype html>
<html><head><meta charset="utf-8">
<link rel="stylesheet" href="${cssSrc}">
<script nonce="${NONCE}">
  window.__spike = { violations: [], marks: {} };
  window.addEventListener("securitypolicyviolation", (e) => {
    window.__spike.violations.push({ directive: e.violatedDirective, blocked: e.blockedURI });
  });
  window.acquireVsCodeApi = () => ({
    postMessage: (m) => { window.__lastMessage = m; },
    getState: () => undefined,
    setState: () => {},
  });
  window.__spike.marks.start = performance.now();
</script>
</head><body>
<div id="frontmatter-panel"><div class="frontmatter-panel-inner"></div></div>
<div id="editor-loading">Loading…</div><div id="editor"></div><div id="version-footer"></div>
${mermaidTagHtml}
<script nonce="${NONCE}" src="${webviewSrc}"></script>
<script nonce="${NONCE}">
  window.__spike.marks.afterWebview = performance.now();
  window.__spike.webviewLoaded = true;
  window.__spike.hasMermaid = typeof window.mermaid !== "undefined";
${injectOnDemand ? `
  window.__spike.injectMermaid = () => new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "/dist/mermaid.min.js";
    s.nonce = ${JSON.stringify(NONCE)};
    s.onload = () => resolve(typeof window.mermaid !== "undefined");
    s.onerror = () => reject(new Error("mermaid script load failed"));
    document.head.appendChild(s);
  });
` : ""}
</script>
<script nonce="${NONCE}">
  // Render probe runs after optional relay injection; no network beyond local.
  window.__spike.runRender = async () => {
    try {
      if (typeof window.mermaid === "undefined") return { rendered: false, reason: "mermaid absent" };
      window.mermaid.initialize({ startOnLoad: false, securityLevel: "strict" });
      const out = await window.mermaid.render("spike-svg", "graph TD\\n  A-->B");
      return { rendered: typeof out.svg === "string" && out.svg.includes("<svg"), svgBytes: out.svg.length };
    } catch (e) {
      return { rendered: false, reason: String(e && e.message || e) };
    }
  };
</script>
</body></html>`;
}

async function measurePage(browser, url, { inject = false } = {}) {
  const context = await browser.newContext({ bypassCSP: false });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message).slice(0, 300)));
  const start = Date.now();
  await page.goto(url, { waitUntil: "load", timeout: 60_000 });
  const loadMs = Date.now() - start;
  await page.waitForTimeout(200);
  const info = await page.evaluate(async (doInject) => {
    const resources = performance.getEntriesByType("resource").map((r) => ({
      name: r.name,
      initiatorType: r.initiatorType,
      transferSize: r.transferSize,
      encodedBodySize: r.encodedBodySize,
      decodedBodySize: r.decodedBodySize,
      durationMs: +r.duration.toFixed(1),
    }));
    let relay = null;
    if (doInject && window.__spike.injectMermaid) {
      const ok = await window.__spike.injectMermaid();
      relay = { injected: ok, hasMermaid: typeof window.mermaid !== "undefined" };
    }
    const render = window.__spike.runRender ? await window.__spike.runRender() : null;
    return {
      marks: window.__spike.marks,
      violations: window.__spike.violations,
      hasMermaid: window.__spike.hasMermaid,
      resources,
      relay,
      render,
    };
  }, inject);
  const scripts = info.resources.filter((r) => r.name.endsWith(".js") || r.name.includes(".js?"));
  const jsBytes = scripts.reduce((s, r) => s + r.decodedBodySize, 0);
  const totalTransfer = info.resources.reduce((s, r) => s + r.transferSize, 0);
  await context.close();
  return { url, loadMs, jsBytes, jsFiles: scripts.map((r) => ({ name: r.name, decodedBodySize: r.decodedBodySize })), totalTransfer, ...info, errors };
}

async function measureCacheBust(browser, route) {
  const context = await browser.newContext({ bypassCSP: false });
  const page = await context.newPage();
  const loads = [];
  for (let i = 0; i < 2; i++) {
    const beforeCount = requests.length;
    const start = Date.now();
    await page.goto(`http://127.0.0.1:${server.address().port}${route}`, {
      waitUntil: "load",
      timeout: 60_000,
    });
    await page.waitForTimeout(150);
    const info = await page.evaluate(() => ({
      resources: performance.getEntriesByType("resource").map((r) => ({
        name: new URL(r.name).pathname + new URL(r.name).search,
        transferSize: r.transferSize,
        decodedBodySize: r.decodedBodySize,
        durationMs: +r.duration.toFixed(1),
      })),
      webviewLoaded: !!window.__spike?.webviewLoaded,
    }));
    const assetRequests = requests
      .slice(beforeCount)
      .filter((r) => r.path === "/dist/webview.js" || r.path === "/dist/webview.css");
    loads.push({
      load: i + 1,
      wallMs: Date.now() - start,
      assetRequestsSinceStart: assetRequests.map((r) => r.path + r.query),
      resources: info.resources,
    });
  }
  await context.close();
  return { route, loads };
}

const main = async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const before = await measurePage(browser, `${base}/before`);
    const afterPlain = await measurePage(browser, `${base}/after-plain`);
    const afterMermaid = await measurePage(browser, `${base}/after-mermaid`);
    const afterRelay = await measurePage(browser, `${base}/after-relay`, { inject: true });
    const cacheStable = await measureCacheBust(browser, "/cache-stable");
    const cacheBust = await measureCacheBust(browser, "/cache-bust");
    const report = {
      generatedAt: new Date().toISOString(),
      machine: { platform: process.platform, arch: process.arch, node: process.version, chrome: await browser.version() },
      assetBytes: { webviewJs: WEBVIEW_JS, webviewCss: WEBVIEW_CSS, mermaidMinJs: MERMAID_JS },
      expected: {
        beforePlainJs: WEBVIEW_JS + MERMAID_JS,
        afterPlainJs: WEBVIEW_JS,
        savedBytes: MERMAID_JS,
        savedPercent: +((MERMAID_JS / (WEBVIEW_JS + MERMAID_JS)) * 100).toFixed(1),
      },
      pages: { before, afterPlain, afterMermaid, afterRelay },
      cacheBust: { stable: cacheStable, bust: cacheBust },
    };
    fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
    console.log(
      JSON.stringify(
        {
          out: OUT,
          before: { jsBytes: before.jsBytes, loadMs: before.loadMs, render: before.render, violations: before.violations.length },
          afterPlain: { jsBytes: afterPlain.jsBytes, loadMs: afterPlain.loadMs, hasMermaid: afterPlain.hasMermaid, errors: afterPlain.errors.slice(0, 2) },
          afterMermaid: { jsBytes: afterMermaid.jsBytes, loadMs: afterMermaid.loadMs, render: afterMermaid.render, violations: afterMermaid.violations.length },
          afterRelay: { initialJsBytes: afterRelay.jsFiles.filter((f) => !f.name.includes("mermaid")).reduce((s, f) => s + f.decodedBodySize, 0), jsFiles: afterRelay.jsFiles.map((f) => f.name), relay: afterRelay.relay, render: afterRelay.render, violations: afterRelay.violations.length },
          cache: {
            stableLoads: cacheStable.loads.map((l) => ({ wallMs: l.wallMs, assetRequests: l.assetRequestsSinceStart })),
            bustLoads: cacheBust.loads.map((l) => ({ wallMs: l.wallMs, assetRequests: l.assetRequestsSinceStart })),
          },
        },
        null,
        2,
      ),
    );
  } finally {
    await browser.close();
    server.close();
  }
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
