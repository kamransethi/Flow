/** @jest-environment node */
/**
 * Spec 145 lint:arch ratchets (AC 3, 4, 6, 7, 12), run against fixture source
 * trees (LINT_ARCH_ROOT) with only the rule under test enabled
 * (LINT_ARCH_RULES). Rule ids and baseline shapes the implementation must use
 * (all in harness/checks/baselines/architecture-baseline.json, shrink-only, stale entries fail):
 *
 *   raw-post-message      Record<file, count>   raw `.postMessage(` calls
 *   literal-message-type  Record<file, count>   `{ type: "literal" }` sent
 *   show-message          string[] of files     vscode.window.show*Message
 *   output-channel        (no baseline)         createOutputChannel
 *   debug-spec            (no baseline)         tracked zz-* / *debug*.spec.ts
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";

const LINT_SCRIPT = path.resolve(__dirname, "../checks/lint-architecture.js");
const REPO = path.resolve(__dirname, "../..");

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "lint-ratchet-fixture-"));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function write(relPath: string, content: string): void {
  const full = path.join(root, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

function baseline(value: Record<string, unknown>): void {
  write(
    "harness/checks/baselines/architecture-baseline.json",
    JSON.stringify(value),
  );
}

function lint(
  rule: string,
  at: string = root,
): { status: number | null; output: string } {
  const result = spawnSync(process.execPath, [LINT_SCRIPT], {
    encoding: "utf8",
    env: { ...process.env, LINT_ARCH_ROOT: at, LINT_ARCH_RULES: rule },
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

describe("raw-post-message (AC 3)", () => {
  const RAW = "declare const w: any;\nw.postMessage({ type: X });\n";

  it("fails on a raw .postMessage( in a new webview file", () => {
    write("src/webview/features/a.ts", RAW);
    const r = lint("raw-post-message");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/webview/features/a.ts");
  });

  it("fails on a raw host webview.postMessage( in a new handler", () => {
    write(
      "src/editor/handlers/newHandler.ts",
      "export function f(ctx: { webview: { postMessage(m: unknown): void } }) {\n  ctx.webview.postMessage({ type: X });\n}\n",
    );
    const r = lint("raw-post-message");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/editor/handlers/newHandler.ts");
  });

  it("passes on the typed helpers", () => {
    write(
      "src/webview/features/a.ts",
      "postTypedMessage(MessageType.EDIT, { content: 'x' });\npostToWebview(webview, MessageType.PDF_PANEL_ERROR, { message: 'x' });\n",
    );
    expect(lint("raw-post-message").status).toBe(0);
  });

  it("exempts the helpers' own definitions", () => {
    write("src/shared/messageTypes.ts", "api?.postMessage({ type });\n");
    write("src/core/postToWebview.ts", "webview.postMessage({ type });\n");
    expect(lint("raw-post-message").status).toBe(0);
  });

  it("ignores test files", () => {
    write("src/__tests__/a.test.ts", "webview.postMessage({ type: 'x' });\n");
    expect(lint("raw-post-message").status).toBe(0);
  });

  it("accepts a baselined count but fails when the count rises", () => {
    write("src/webview/features/a.ts", RAW + RAW);
    baseline({
      "raw-post-message": { "src/webview/features/a.ts": 2 },
    });
    expect(lint("raw-post-message").status).toBe(0);

    write("src/webview/features/a.ts", RAW + RAW + RAW);
    const r = lint("raw-post-message");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/webview/features/a.ts");
  });

  it("fails when the baseline exceeds the real count (stale)", () => {
    write("src/webview/features/a.ts", RAW);
    baseline({
      "raw-post-message": { "src/webview/features/a.ts": 3 },
    });
    const r = lint("raw-post-message");
    expect(r.status).toBe(1);
    expect(r.output).toContain("stale baseline entry");
  });

  it("fails when a baselined file no longer has the call (stale)", () => {
    write("src/webview/features/a.ts", "export const a = 1;\n");
    baseline({
      "raw-post-message": { "src/webview/features/a.ts": 1 },
    });
    const r = lint("raw-post-message");
    expect(r.status).toBe(1);
    expect(r.output).toContain("stale baseline entry");
  });
});

describe("literal-message-type (AC 4)", () => {
  it("fails on a string-literal type in a message sent to the host", () => {
    write(
      "src/webview/features/a.ts",
      'vscode.postMessage({ type: "refreshNow", force: true });\n',
    );
    const r = lint("literal-message-type");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/webview/features/a.ts");
  });

  it("fails on a string-literal type in a message sent to the webview", () => {
    write(
      "src/editor/handlers/newHandler.ts",
      'ctx.webview.postMessage({ type: "refreshNow" });\n',
    );
    const r = lint("literal-message-type");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/editor/handlers/newHandler.ts");
  });

  it("passes when the type is a MessageType member", () => {
    write(
      "src/webview/features/a.ts",
      "vscode.postMessage({ type: MessageType.EDIT, content: 'x' });\n",
    );
    expect(lint("literal-message-type").status).toBe(0);
  });

  it("does not flag an unrelated object with a type field", () => {
    write(
      "src/webview/features/a.ts",
      'export const schema = { type: "object", properties: {} };\nexport const tok = { type: "heading" };\n',
    );
    expect(lint("literal-message-type").status).toBe(0);
  });

  it("is strict at zero: a baseline entry no longer allows a literal type", () => {
    write("src/webview/features/a.ts", 'vscode.postMessage({ type: "a" });\n');
    baseline({
      "literal-message-type": { "src/webview/features/a.ts": 1 },
    });
    const r = lint("literal-message-type");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/webview/features/a.ts");
  });
});

describe("output-channel (AC 6)", () => {
  const CREATE =
    'import * as vscode from "vscode";\nexport const c = vscode.window.createOutputChannel("X");\n';

  it("fails on createOutputChannel in a feature file", () => {
    write("src/features/a.ts", CREATE);
    const r = lint("output-channel");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/features/a.ts");
  });

  it("fails in an editor handler", () => {
    write("src/editor/handlers/hostCommandHandler.ts", CREATE);
    expect(lint("output-channel").status).toBe(1);
  });

  it("allows the logger", () => {
    write("src/core/logger.ts", CREATE);
    expect(lint("output-channel").status).toBe(0);
  });

  it.each(["src/features/plugins/pluginOutput.ts"])(
    "allows the ADR 0010 streamed-subprocess file %s",
    (file) => {
      write(file, CREATE);
      expect(lint("output-channel").status).toBe(0);
    },
  );

  it("is clean on the real tree: hostCommandHandler logs through the logger", () => {
    expect(lint("output-channel", REPO).status).toBe(0);
    const handler = fs.readFileSync(
      path.join(REPO, "src/editor/handlers/hostCommandHandler.ts"),
      "utf8",
    );
    expect(handler).not.toContain("createOutputChannel");
    expect(handler).toMatch(/logInfo|logWarn|logError/);
    expect(handler).toContain("core/logger");
  });
});

describe("show-message (AC 7)", () => {
  it.each(["showInformationMessage", "showWarningMessage", "showErrorMessage"])(
    "fails on vscode.window.%s outside notifications.ts",
    (fn) => {
      write(
        "src/features/a.ts",
        `import * as vscode from "vscode";\nvscode.window.${fn}("x");\n`,
      );
      const r = lint("show-message");
      expect(r.status).toBe(1);
      expect(r.output).toContain("src/features/a.ts");
    },
  );

  it("allows src/features/notifications.ts", () => {
    write(
      "src/features/notifications.ts",
      'import * as vscode from "vscode";\nvscode.window.showErrorMessage("x");\n',
    );
    expect(lint("show-message").status).toBe(0);
  });

  it("does not flag other window.show* calls", () => {
    write(
      "src/features/a.ts",
      "vscode.window.showQuickPick([]);\nvscode.window.showInputBox();\nvscode.window.showTextDocument(d);\n",
    );
    expect(lint("show-message").status).toBe(0);
  });

  it("accepts a baselined file but fails on a stale entry", () => {
    write("src/features/a.ts", 'vscode.window.showErrorMessage("x");\n');
    baseline({ "show-message": ["src/features/a.ts"] });
    expect(lint("show-message").status).toBe(0);

    write("src/features/a.ts", "export const a = 1;\n");
    const r = lint("show-message");
    expect(r.status).toBe(1);
    expect(r.output).toContain("stale baseline entry");
  });

  it("fails on a new file even when another file is baselined", () => {
    write("src/features/a.ts", 'vscode.window.showErrorMessage("x");\n');
    write("src/features/b.ts", 'vscode.window.showErrorMessage("y");\n');
    baseline({ "show-message": ["src/features/a.ts"] });
    const r = lint("show-message");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/features/b.ts");
  });
});

describe("debug-spec (AC 12)", () => {
  function gitFixture(files: Record<string, string>): void {
    for (const [f, c] of Object.entries(files)) write(f, c);
    write("src/index.ts", "export const a = 1;\n");
    const run = (args: string[]) =>
      spawnSync("git", args, { cwd: root, encoding: "utf8" });
    run(["init", "-q"]);
    run(["add", "-A"]);
  }

  it.each([
    "src/__tests__/playwright/zz-scratch.spec.ts",
    "src/__tests__/e2e/zz-probe.spec.ts",
    "src/__tests__/playwright/menu-debug.spec.ts",
    "src/__tests__/e2e/debug.spec.ts",
  ])("fails on a tracked %s", (file) => {
    gitFixture({ [file]: "export {};\n" });
    const r = lint("debug-spec");
    expect(r.status).toBe(1);
    expect(r.output).toContain(file);
  });

  it("passes on ordinary spec names", () => {
    gitFixture({
      "src/__tests__/playwright/menu.spec.ts": "export {};\n",
      "src/__tests__/e2e/debugger-integration.test.ts": "export {};\n",
    });
    expect(lint("debug-spec").status).toBe(0);
  });

  it("is clean on the real tree", () => {
    expect(lint("debug-spec", REPO).status).toBe(0);
  });
});

describe("eslint-baseline (AC 8, 9, 10)", () => {
  const BASE = "harness/checks/baselines/architecture-baseline.json";
  const FILE = "src/webview/features/old.ts";
  const lines = (n: number) =>
    Array.from({ length: n }, (_, i) => `export const v${i} = ${i};`).join(
      "\n",
    ) + "\n";

  describe.each([
    [
      "eslint:no-console",
      "console.log(1);\nconsole.warn(2);\n",
      "console.log(1);\nconsole.warn(2);\nconsole.error(3);\n",
      "console.log(1);\n",
    ],
    [
      "eslint:no-explicit-any",
      "export const a: any = 1;\nexport const b = 1 as any;\n",
      "export const a: any = 1;\nexport const b = 1 as any;\nexport const m = new Map<string, any>();\n",
      "export const a: any = 1;\n",
    ],
  ])("%s", (key, atCeiling, risen, fallen) => {
    it("passes at the recorded count", () => {
      baseline({ [key]: { [FILE]: 2 } });
      write(FILE, atCeiling);
      expect(lint("eslint-baseline").status).toBe(0);
    });

    it("fails when the count rises above the ceiling", () => {
      baseline({ [key]: { [FILE]: 2 } });
      write(FILE, risen);
      const r = lint("eslint-baseline");
      expect(r.status).toBe(1);
      expect(r.output).toContain(`${FILE} has 3`);
    });

    it("reports a lowered count as stale", () => {
      baseline({ [key]: { [FILE]: 2 } });
      write(FILE, fallen);
      const r = lint("eslint-baseline");
      expect(r.status).toBe(1);
      expect(r.output).toContain(BASE);
      expect(r.output).toContain("2 recorded, 1 now");
    });

    it("reports a missing file as stale", () => {
      baseline({ [key]: { [FILE]: 2 } });
      const r = lint("eslint-baseline");
      expect(r.status).toBe(1);
      expect(r.output).toContain(`stale baseline entry "${FILE}"`);
    });
  });

  it.each([
    ["Record<string, any>", "export type R = Record<string, any>;\n"],
    ["string | any", "export type U = string | any;\n"],
    ["Foo & any", "type Foo = { a: 1 };\nexport type I = Foo & any;\n"],
    ["any[]", "export function f(xs: any[]) {\n  return xs;\n}\n"],
  ])("counts an explicit any written as %s", (_label, src) => {
    baseline({ "eslint:no-explicit-any": { [FILE]: 0 } });
    write(FILE, src);
    const r = lint("eslint-baseline");
    expect(r.status).toBe(1);
    expect(r.output).toContain(`${FILE} has 1`);
  });

  it("does not count console or any inside comments", () => {
    baseline({ "eslint:no-console": { [FILE]: 1 } });
    write(FILE, "// console.log(0);\n/* const x: any */\nconsole.log(1);\n");
    expect(lint("eslint-baseline").status).toBe(0);
  });

  describe("eslint:max-lines", () => {
    it("passes when the file is at its recorded ceiling", () => {
      baseline({ "eslint:max-lines": { [FILE]: 900 } });
      write(FILE, lines(900));
      expect(lint("eslint-baseline").status).toBe(0);
    });

    it("reports a ceiling above the current count as stale", () => {
      baseline({ "eslint:max-lines": { [FILE]: 900 } });
      write(FILE, lines(850));
      const r = lint("eslint-baseline");
      expect(r.status).toBe(1);
      expect(r.output).toContain("900 recorded, 850 now");
    });

    it("reports a file now at or under 800 lines as stale", () => {
      baseline({ "eslint:max-lines": { [FILE]: 900 } });
      write(FILE, lines(800));
      const r = lint("eslint-baseline");
      expect(r.status).toBe(1);
      expect(r.output).toContain("800 lines is within 800");
    });

    it("reports a missing file as stale", () => {
      baseline({ "eslint:max-lines": { [FILE]: 900 } });
      const r = lint("eslint-baseline");
      expect(r.status).toBe(1);
      expect(r.output).toContain("the file no longer exists");
    });
  });

  describe("eslint:child-process", () => {
    const HOST = "src/services/old.ts";

    it("passes while the baselined file still imports child_process", () => {
      baseline({ "eslint:child-process": [HOST] });
      write(
        HOST,
        'import { spawn } from "child_process";\nexport { spawn };\n',
      );
      expect(lint("eslint-baseline").status).toBe(0);
    });

    it("reports a baselined file that no longer imports it as stale", () => {
      baseline({ "eslint:child-process": [HOST] });
      write(HOST, "export const a = 1;\n");
      const r = lint("eslint-baseline");
      expect(r.status).toBe(1);
      expect(r.output).toContain("it no longer imports child_process");
    });
  });

  it("is clean on the real tree", () => {
    expect(lint("eslint-baseline", REPO).status).toBe(0);
  });
});

describe("long-running-operation", () => {
  it("fails on a raw spinner status message", () => {
    write(
      "src/features/newThing.ts",
      'vscode.window.setStatusBarMessage("$(sync~spin) Working…");\n',
    );
    const r = lint("long-running-operation");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/features/newThing.ts");
    expect(r.output).toContain("startLongRunningOperation");
  });

  it("fails on withProgress outside the documented exceptions", () => {
    write(
      "src/features/newThing.ts",
      "vscode.window.withProgress({}, () => 1);\n",
    );
    expect(lint("long-running-operation").status).toBe(1);
  });

  it("fails when a known entry point drops the shared helper", () => {
    write("src/features/documentExport.ts", "export const a = 1;\n");
    const r = lint("long-running-operation");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/features/documentExport.ts");
  });

  it("passes on the shared helper", () => {
    write(
      "src/features/documentExport.ts",
      "startLongRunningOperation({ title: 'Export', statusMessage: 'Exporting' });\n",
    );
    expect(lint("long-running-operation").status).toBe(0);
  });

  it("is clean on the real tree", () => {
    expect(lint("long-running-operation", REPO).status).toBe(0);
  });
});
