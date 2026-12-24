/** @jest-environment node */
/**
 * ADR 0033: release credential resolution for product IDs. Tokens are looked
 * up by publisher key first and fall back to the generic key; errors name keys
 * only and never leak values.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const creds = createRequire(__filename)(
  path.join(REPO, "scripts/lib/releaseCredentials.js"),
) as {
  parseProductId(value: string): {
    id: string;
    publisher: string;
    name: string;
  };
  tokenKeyCandidates(
    product: { id: string; publisher: string; name: string },
    registry: "marketplace" | "openvsx",
  ): string[];
  parseCredentialText(text: string): Map<string, string>;
  resolveToken(opts: {
    product: { id: string; publisher: string; name: string };
    registry: "marketplace" | "openvsx";
    env?: Record<string, string | undefined>;
    filePath?: string;
  }): { key: string; value: string };
};

const product = creds.parseProductId("kamransethi.gpt-ai-markdown-editor");
let tmpDir: string;
let envFile: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "release-creds-"));
  envFile = path.join(tmpDir, "CREDENTIALS.env");
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("parseProductId", () => {
  it("parses publisher and extension name", () => {
    expect(creds.parseProductId("kamransethi.gpt-ai-markdown-editor")).toEqual({
      id: "kamransethi.gpt-ai-markdown-editor",
      publisher: "kamransethi",
      name: "gpt-ai-markdown-editor",
    });
    expect(
      creds.parseProductId("legacy-publisher.gpt-ai-markdown-editor"),
    ).toEqual({
      id: "legacy-publisher.gpt-ai-markdown-editor",
      publisher: "legacy-publisher",
      name: "gpt-ai-markdown-editor",
    });
  });

  it("rejects missing or malformed product ids", () => {
    for (const bad of [
      "flow",
      ".flow",
      "kamransethi.",
      "Flux Software.flow",
      "a.b.c",
    ]) {
      expect(() => creds.parseProductId(bad)).toThrow(/Invalid product id/);
    }
  });
});

describe("token keys", () => {
  it("prefers the publisher-suffixed key and falls back to the generic key", () => {
    expect(creds.tokenKeyCandidates(product, "marketplace")).toEqual([
      "VSCODE_MARKETPLACE_PAT_KAMRANSETHI",
      "VSCODE_MARKETPLACE_PAT",
    ]);
    expect(creds.tokenKeyCandidates(product, "openvsx")).toEqual([
      "OPEN_VSX_PAT_KAMRANSETHI",
      "OPEN_VSX_PAT",
    ]);
  });
});

describe("parseCredentialText", () => {
  it("handles CRLF, export, comments, quotes and '=' in values", () => {
    const parsed = creds.parseCredentialText(
      "\uFEFF# comment\r\nexport A=one\r\nB=\"two=three\"\r\nC='four'\r\nD= five \r\ninvalid line\r\n",
    );
    expect(parsed.get("A")).toBe("one");
    expect(parsed.get("B")).toBe("two=three");
    expect(parsed.get("C")).toBe("four");
    expect(parsed.get("D")).toBe("five");
    expect(parsed.has("invalid line")).toBe(false);
  });
});

describe("resolveToken", () => {
  it("uses an environment override before the file", () => {
    fs.writeFileSync(
      envFile,
      "VSCODE_MARKETPLACE_PAT_KAMRANSETHI=file-token\n",
      "utf8",
    );
    const token = creds.resolveToken({
      product,
      registry: "marketplace",
      env: { VSCODE_MARKETPLACE_PAT_KAMRANSETHI: "env-token" },
      filePath: envFile,
    });
    expect(token).toEqual({
      key: "VSCODE_MARKETPLACE_PAT_KAMRANSETHI",
      value: "env-token",
    });
  });

  it("prefers the suffixed file key over the unsuffixed fallback", () => {
    fs.writeFileSync(
      envFile,
      [
        "VSCODE_MARKETPLACE_PAT=generic",
        "VSCODE_MARKETPLACE_PAT_KAMRANSETHI=flux",
      ].join("\n"),
      "utf8",
    );
    expect(
      creds.resolveToken({
        product,
        registry: "marketplace",
        env: {},
        filePath: envFile,
      }),
    ).toEqual({ key: "VSCODE_MARKETPLACE_PAT_KAMRANSETHI", value: "flux" });
  });

  it("falls back to the generic key for Open VSX", () => {
    fs.writeFileSync(envFile, "OPEN_VSX_PAT=openvsx-token\n", "utf8");
    expect(
      creds.resolveToken({
        product,
        registry: "openvsx",
        env: {},
        filePath: envFile,
      }),
    ).toEqual({ key: "OPEN_VSX_PAT", value: "openvsx-token" });
  });

  it("names only the keys and file when missing, never another value", () => {
    fs.writeFileSync(envFile, "OTHER_SECRET=do-not-leak\n", "utf8");
    let caught: Error | undefined;
    try {
      creds.resolveToken({
        product,
        registry: "marketplace",
        env: {},
        filePath: envFile,
      });
    } catch (err) {
      caught = err as Error;
    }
    expect(caught).toBeDefined();
    expect(caught!.message).toContain("VSCODE_MARKETPLACE_PAT_KAMRANSETHI");
    expect(caught!.message).toContain("VSCODE_MARKETPLACE_PAT");
    expect(caught!.message).toContain(envFile);
    expect(caught!.message).not.toContain("do-not-leak");
  });
});
