/**
 * @jest-environment node
 */
import * as http from "http";
import type { AddressInfo } from "net";
import { nodeHttpGet } from "../../services/httpClient";

function serve(
  handler: http.RequestListener,
): Promise<{ url: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        url: `http://127.0.0.1:${port}/file`,
        close: () => new Promise<void>((r) => server.close(() => r())),
      });
    });
  });
}

describe("nodeHttpGet onProgress (spec 165)", () => {
  it("reports received bytes against content-length", async () => {
    const body = Buffer.alloc(200_000, 7);
    const server = await serve((_req, res) => {
      res.writeHead(200, { "content-length": String(body.length) });
      res.end(body);
    });
    const calls: Array<[number, number]> = [];
    try {
      const res = await nodeHttpGet(server.url, {
        onProgress: (received, total) => calls.push([received, total]),
      });
      expect(res.status).toBe(200);
      expect(res.body.length).toBe(body.length);
    } finally {
      await server.close();
    }
    expect(calls.length).toBeGreaterThan(0);
    expect(calls[calls.length - 1]).toEqual([body.length, body.length]);
    for (let i = 1; i < calls.length; i++) {
      expect(calls[i][0]).toBeGreaterThanOrEqual(calls[i - 1][0]);
    }
  });

  it("reports a total of 0 without content-length", async () => {
    const server = await serve((_req, res) => {
      res.writeHead(200);
      res.write("abc");
      res.end("def");
    });
    const calls: Array<[number, number]> = [];
    try {
      await nodeHttpGet(server.url, {
        onProgress: (received, total) => calls.push([received, total]),
      });
    } finally {
      await server.close();
    }
    expect(calls[calls.length - 1]).toEqual([6, 0]);
  });
});
