/**
 * @jest-environment node
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  ensureModel,
  type SemanticModelSpec,
} from "../../services/semanticModel";
import type { HttpGet } from "../../services/httpClient";
import { sha256Hex } from "../../services/sha256";

const BODIES: Record<string, Buffer> = {
  "config.json": Buffer.from('{"a":1}'),
  "onnx/model_quantized.onnx": Buffer.alloc(1000, 3),
};

function spec(overrides: Record<string, string> = {}): SemanticModelSpec {
  const files: Record<string, string> = {};
  for (const [rel, body] of Object.entries(BODIES))
    files[rel] = sha256Hex(body);
  return {
    id: "Org/model",
    baseUrl: "https://example.test/models/",
    files: { ...files, ...overrides },
  };
}

function fakeHttp(): { http: HttpGet; urls: string[] } {
  const urls: string[] = [];
  const http: HttpGet = async (url, options) => {
    urls.push(url);
    const rel = url.replace("https://example.test/models/Org/model/", "");
    const body = BODIES[rel];
    if (!body) return { status: 404, body: Buffer.alloc(0) };
    options?.onProgress?.(body.length, body.length);
    return { status: 200, body };
  };
  return { http, urls };
}

let tmp = "";
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "semantic-model-"));
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("ensureModel (spec 165)", () => {
  it("downloads every file, verifies it and reports aggregated progress", async () => {
    const { http, urls } = fakeHttp();
    const target = path.join(tmp, "target");
    const progress: Array<[number, number]> = [];
    const dir = await ensureModel({
      http,
      model: spec(),
      targetDir: target,
      onProgress: (d, t) => progress.push([d, t]),
    });
    expect(dir).toBe(target);
    expect(urls).toEqual([
      "https://example.test/models/Org/model/config.json",
      "https://example.test/models/Org/model/onnx/model_quantized.onnx",
    ]);
    expect(
      fs.readFileSync(path.join(target, "onnx", "model_quantized.onnx")),
    ).toEqual(BODIES["onnx/model_quantized.onnx"]);
    expect(progress[progress.length - 1]).toEqual([1007, 1007]);
  });

  it("uses the pinned Hugging Face resolve URL when a revision is set", async () => {
    const urls: string[] = [];
    const http: HttpGet = async (url) => {
      urls.push(url);
      const rel = url.replace(
        "https://huggingface.co/Org/model/resolve/abc123/",
        "",
      );
      return { status: 200, body: BODIES[rel] ?? Buffer.alloc(0) };
    };
    await ensureModel({
      http,
      model: {
        id: "Org/model",
        baseUrl: "https://huggingface.co/",
        revision: "abc123",
        files: spec().files,
      },
      targetDir: path.join(tmp, "target"),
    });
    expect(urls).toEqual([
      "https://huggingface.co/Org/model/resolve/abc123/config.json",
      "https://huggingface.co/Org/model/resolve/abc123/onnx/model_quantized.onnx",
    ]);
  });

  it("skips files that already match", async () => {
    const target = path.join(tmp, "target");
    await ensureModel({
      http: fakeHttp().http,
      model: spec(),
      targetDir: target,
    });
    const { http, urls } = fakeHttp();
    await ensureModel({ http, model: spec(), targetDir: target });
    expect(urls).toEqual([]);
  });

  it("throws naming the file on a hash mismatch and leaves no temp file", async () => {
    const target = path.join(tmp, "target");
    await expect(
      ensureModel({
        http: fakeHttp().http,
        model: spec({ "config.json": "0".repeat(64) }),
        targetDir: target,
      }),
    ).rejects.toThrow(/config\.json/);
    expect(fs.existsSync(target) ? fs.readdirSync(target) : []).toEqual([]);
  });

  it("copies from the dev checkout instead of downloading", async () => {
    const ext = path.join(tmp, "ext");
    for (const [rel, body] of Object.entries(BODIES)) {
      const file = path.join(ext, "flow-assets", "models", "Org", "model", rel);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, body);
    }
    const { http, urls } = fakeHttp();
    const target = path.join(tmp, "target");
    await ensureModel({
      http,
      extensionPath: ext,
      model: spec(),
      targetDir: target,
    });
    expect(urls).toEqual([]);
    expect(fs.readFileSync(path.join(target, "config.json"), "utf8")).toBe(
      '{"a":1}',
    );
  });
});
