/** @jest-environment node */
/**
 * Spec 145 AC 5: `postToWebview<T>(webview, type, payload)` in
 * src/core/postToWebview.ts is typed by HostToWebviewPayloadMap, posts
 * `{ type, ...payload }` and returns the postMessage result. The type-level
 * half compiles fixture snippets with the TypeScript API and asserts the
 * wrong key or payload is a compile error.
 */
import * as path from "path";
import * as ts from "typescript";
import { postToWebview } from "../../core/postToWebview";
import { MessageType } from "../../shared/messageTypes";

describe("postToWebview at runtime", () => {
  it("posts { type, ...payload } and returns the postMessage result", async () => {
    const postMessage = jest.fn().mockResolvedValue(true);
    const result = await postToWebview(
      { postMessage },
      MessageType.PDF_PANEL_ERROR,
      { message: "boom" },
    );
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.PDF_PANEL_ERROR,
      message: "boom",
    });
    expect(result).toBe(true);
  });

  it("returns false when the webview refuses the message (disposed panel)", async () => {
    const postMessage = jest.fn().mockResolvedValue(false);
    const result = await postToWebview(
      { postMessage },
      MessageType.PDF_PANEL_GOTO,
      { fragment: "page=2" },
    );
    expect(result).toBe(false);
  });

  it("does not let a payload field override the type", async () => {
    const postMessage = jest.fn().mockResolvedValue(true);
    await postToWebview({ postMessage }, MessageType.PDF_PANEL_ERROR, {
      message: "x",
      ...({ type: "evil" } as object),
    });
    expect(postMessage.mock.calls[0][0].type).toBe(MessageType.PDF_PANEL_ERROR);
  });
});

describe("postToWebview types", () => {
  jest.setTimeout(120000);

  const SRC = path.resolve(__dirname, "../..");
  const FIXTURE = path.join(SRC, "__tests__/core/__postToWebviewFixture.ts");
  const isFixture = (f: string) =>
    path.normalize(f).toLowerCase() === path.normalize(FIXTURE).toLowerCase();

  function diagnostics(body: string): string[] {
    const configPath = path.resolve(SRC, "../tsconfig.json");
    const cfg = ts.readConfigFile(configPath, ts.sys.readFile);
    const parsed = ts.parseJsonConfigFileContent(
      cfg.config,
      ts.sys,
      path.dirname(configPath),
    );
    const options: ts.CompilerOptions = {
      ...parsed.options,
      noEmit: true,
      skipLibCheck: true,
    };
    const host = ts.createCompilerHost(options);
    const origRead = host.readFile.bind(host);
    const origExists = host.fileExists.bind(host);
    const origSource = host.getSourceFile.bind(host);
    host.fileExists = (f) => isFixture(f) || origExists(f);
    host.readFile = (f) => (isFixture(f) ? body : origRead(f));
    host.getSourceFile = (f, lang, onErr, shouldCreate) =>
      isFixture(f)
        ? ts.createSourceFile(f, body, lang)
        : origSource(f, lang, onErr, shouldCreate);
    const program = ts.createProgram([FIXTURE], options, host);
    const fixtureFile =
      program.getSourceFile(FIXTURE) ??
      program.getSourceFiles().find((f) => isFixture(f.fileName));
    return ts
      .getPreEmitDiagnostics(program, fixtureFile)
      .filter((d) => d.file && isFixture(d.file.fileName))
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
  }

  const PRELUDE =
    'import { postToWebview } from "../../core/postToWebview";\n' +
    'import { MessageType } from "../../shared/messageTypes";\n' +
    "declare const w: { postMessage(m: unknown): Promise<boolean> };\n";

  it("accepts a valid key with its payload", () => {
    const d = diagnostics(
      PRELUDE +
        "export const ok = postToWebview(w, MessageType.PDF_PANEL_ERROR, { message: 'x' });\n",
    );
    expect(d).toEqual([]);
  });

  it("rejects a key that is not in HostToWebviewPayloadMap", () => {
    const d = diagnostics(
      PRELUDE +
        "export const bad = postToWebview(w, 'not-a-real-type' as const, {});\n",
    );
    expect(d.length).toBeGreaterThan(0);
  });

  it("rejects a payload that does not match the key", () => {
    const d = diagnostics(
      PRELUDE +
        "export const bad = postToWebview(w, MessageType.PDF_PANEL_ERROR, { fragment: 1 });\n",
    );
    expect(d.length).toBeGreaterThan(0);
  });
});
