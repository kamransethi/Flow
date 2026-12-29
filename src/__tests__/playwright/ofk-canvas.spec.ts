/**
 * OpenFlowKit canvas bundle (spec 174 P1) - Playwright tests.
 *
 * Serves dist/ofk-canvas under the webview CSP (nothing but the origin reachable), plays the host side of the
 * OFK_CANVAS_* protocol and asserts: the canvas draws, nothing leaves the origin, no CSP violation, no AI / Share /
 * Connect UI, and an edit comes back as OFK_CANVAS_CHANGED with valid JSON. Skips when the bundle is not built
 * (the build needs the OpenFlowKit checkout: `node scripts/build-ofk-canvas.js`).
 */
import { test, expect, type Page } from "@playwright/test";
import fs from "fs";
import http from "http";
import type { AddressInfo } from "net";
import path from "path";

const DIST = path.join(__dirname, "../../../dist/ofk-canvas");
const built = fs.existsSync(path.join(DIST, "index.html"));
const requireCanvas = process.env.FLOW_REQUIRE_OFK_CANVAS === "1";

const CSP = [
  "default-src 'none'",
  "manifest-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "connect-src 'self' data:",
].join("; ");

const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".wasm": "application/wasm",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

interface Posted {
  type: string;
  text?: string;
}
type Probe = { __posted: Posted[]; __csp: string[] };

let server: http.Server;
let origin = "";

test.beforeAll(async () => {
  if (!built) {
    if (requireCanvas) {
      throw new Error(
        "FLOW_REQUIRE_OFK_CANVAS=1 requires dist/ofk-canvas/index.html; run npm run build:ofk-canvas or npm run fetch:ofk-canvas first",
      );
    }
    return;
  }
  server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
    let file = path.join(DIST, url === "/" ? "index.html" : url);
    if (
      !file.startsWith(DIST) ||
      !fs.existsSync(file) ||
      fs.statSync(file).isDirectory()
    )
      file = path.join(DIST, "index.html");
    res.writeHead(200, {
      "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream",
      "Content-Security-Policy": CSP,
    });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

test.afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

const posted = (page: Page) =>
  page.evaluate(() => (window as unknown as Probe).__posted);

async function openCanvas(
  page: Page,
  text: string,
): Promise<{ foreign: string[] }> {
  const foreign: string[] = [];
  page.on("request", (request) => {
    if (
      !request.url().startsWith(origin) &&
      !/^(data|blob):/.test(request.url())
    )
      foreign.push(request.url());
  });
  await page.addInitScript(() => {
    const probe = window as unknown as Probe & {
      acquireVsCodeApi: () => unknown;
    };
    probe.__posted = [];
    probe.__csp = [];
    document.addEventListener("securitypolicyviolation", (event) =>
      probe.__csp.push(
        `${event.violatedDirective} ${event.blockedURI} ${event.sourceFile}:${event.lineNumber}:${event.columnNumber}`,
      ),
    );
    probe.acquireVsCodeApi = () => ({
      postMessage: (message: Posted) => probe.__posted.push(message),
    });
  });
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto(`${origin}/index.html`);
  await expect
    .poll(async () =>
      (await posted(page)).some((m) => m.type === "OFK_CANVAS_READY"),
    )
    .toBe(true);
  await page.evaluate(
    (payload) =>
      window.postMessage(
        { type: "OFK_CANVAS_LOAD", text: payload, theme: "light" },
        "*",
      ),
    text,
  );
  await page.locator("canvas").first().waitFor();
  return { foreign };
}

async function rename(page: Page, name: string): Promise<void> {
  await page.locator(".ofk-v2-document-title").click();
  const input = page.getByLabel("Diagram title");
  await input.fill(name);
  await input.press("Enter");
}

test.describe("@smoke ofk canvas bundle", () => {
  test.skip(
    !built && !requireCanvas,
    "dist/ofk-canvas is not built (set OPENFLOWKIT_SRC and run node scripts/build-ofk-canvas.js)",
  );

  test("draws, stays airgapped, hides AI, Share and Connect, and reports edits", async ({
    page,
  }) => {
    const { foreign } = await openCanvas(page, "");
    const box = await page.locator("canvas").first().boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(100);
    expect(box?.height ?? 0).toBeGreaterThan(100);
    await expect(page.getByText(/can't draw the canvas/i)).toHaveCount(0);

    for (const name of [/AI assistant/i, /^Share$/i, /Connect agent/i]) {
      await expect(page.getByRole("button", { name })).toBeHidden();
    }

    await rename(page, "Airgap check");
    await expect
      .poll(
        async () =>
          (await posted(page)).filter((m) => m.type === "OFK_CANVAS_CHANGED")
            .length,
        { timeout: 15000 },
      )
      .toBeGreaterThan(0);
    const changed = (await posted(page))
      .filter((m) => m.type === "OFK_CANVAS_CHANGED")
      .pop();
    const parsed = JSON.parse(changed?.text ?? "") as {
      name: string;
      pages: unknown[];
    };
    expect(parsed.name).toBe("Airgap check");
    expect(changed?.text?.endsWith("\n")).toBe(true);

    expect(foreign).toEqual([]);
    expect(
      await page.evaluate(() => (window as unknown as Probe).__csp),
    ).toEqual([]);
  });

  test("REPLACE swaps the document in place", async ({ page }) => {
    await openCanvas(page, "");
    await rename(page, "First");
    await expect
      .poll(async () =>
        (await posted(page)).some((m) => m.type === "OFK_CANVAS_CHANGED"),
      )
      .toBe(true);
    const text =
      (await posted(page)).filter((m) => m.type === "OFK_CANVAS_CHANGED").pop()
        ?.text ?? "";
    const renamed = text.replace('"First"', '"Second"');
    await page.evaluate(
      (payload) =>
        window.postMessage({ type: "OFK_CANVAS_REPLACE", text: payload }, "*"),
      renamed,
    );
    await expect(page.locator(".ofk-v2-document-title-text")).toHaveText(
      "Second",
    );
  });
});
