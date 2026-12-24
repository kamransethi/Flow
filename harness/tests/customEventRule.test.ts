/** @jest-environment node */
/**
 * webview-custom-event-literal rule in harness/checks/lint-architecture.js, run
 * against fixture source trees (LINT_ARCH_ROOT) with only that rule enabled.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";

const LINT_SCRIPT = path.resolve(__dirname, "../checks/lint-architecture.js");

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "lint-event-fixture-"));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function write(relPath: string, content: string): void {
  const full = path.join(root, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

function lint(): { status: number | null; output: string } {
  const result = spawnSync(process.execPath, [LINT_SCRIPT], {
    encoding: "utf8",
    env: {
      ...process.env,
      LINT_ARCH_ROOT: root,
      LINT_ARCH_RULES: "webview-custom-event-literal",
    },
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

describe("webview-custom-event-literal", () => {
  it("fails on a string-literal CustomEvent name in the webview", () => {
    write(
      "src/webview/a.ts",
      'window.dispatchEvent(new CustomEvent("someEvent"));\n',
    );
    const r = lint();
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/webview/a.ts");
  });

  it("fails on a generic or multi-line literal CustomEvent", () => {
    write(
      "src/webview/a.tsx",
      'window.dispatchEvent(\n  new CustomEvent<{ a: number }>(\n    "someEvent",\n    { detail: { a: 1 } },\n  ),\n);\n',
    );
    expect(lint().status).toBe(1);
  });

  it("allows the event bus, the graph panel and non-literal names", () => {
    write(
      "src/webview/core/extensionEventBus.ts",
      "window.dispatchEvent(new CustomEvent(type, { detail }));\n",
    );
    write(
      "src/webview/graph-panel/foam/c.ts",
      'this.dispatchEvent(new CustomEvent("node-click"));\n',
    );
    write("src/webview/b.ts", "new CustomEvent(eventName, { detail });\n");
    expect(lint().status).toBe(0);
  });

  it("ignores commented examples and code outside the webview", () => {
    write("src/webview/a.ts", '// new CustomEvent("someEvent")\n');
    write("src/editor/p.ts", 'new CustomEvent("flowThemeChanged");\n');
    expect(lint().status).toBe(0);
  });
});
