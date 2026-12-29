/** @jest-environment node */
/**
 * Phase 2 layering guardrails in harness/checks/lint-architecture.js, exercised
 * against small fixture source trees (LINT_ARCH_ROOT) with only the rule
 * under test enabled (LINT_ARCH_RULES). Each rule must fail on a planted
 * violation and pass on the clean tree.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";

const LINT_SCRIPT = path.resolve(
  __dirname,
  "../../../harness/checks/lint-architecture.js",
);

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "lint-arch-fixture-"));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function write(relPath: string, content: string): void {
  const full = path.join(root, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

function lint(rule: string): { status: number | null; output: string } {
  const result = spawnSync(process.execPath, [LINT_SCRIPT], {
    encoding: "utf8",
    env: { ...process.env, LINT_ARCH_ROOT: root, LINT_ARCH_RULES: rule },
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

describe("webview-feature-cross-import", () => {
  it("fails when one flat webview feature imports another", () => {
    write("src/webview/features/a.ts", 'import { b } from "./b";\n');
    write("src/webview/features/b.ts", "export const b = 1;\n");
    const r = lint("webview-feature-cross-import");
    expect(r.status).toBe(1);
    expect(r.output).toContain(
      "src/webview/features/a.ts -> src/webview/features/b.ts",
    );
  });

  it("allows features/index.ts glue and imports within one feature folder", () => {
    write(
      "src/webview/features/index.ts",
      'import "./a";\nimport "./img/x";\n',
    );
    write("src/webview/features/a.ts", "export const a = 1;\n");
    write("src/webview/features/img/x.ts", 'import { y } from "./y";\n');
    write("src/webview/features/img/y.ts", "export const y = 1;\n");
    expect(lint("webview-feature-cross-import").status).toBe(0);
  });

  it("accepts a baselined violation but fails on a stale baseline entry", () => {
    write("src/webview/features/a.ts", 'import { b } from "./b";\n');
    write("src/webview/features/b.ts", "export const b = 1;\n");
    write(
      "harness/checks/baselines/architecture-baseline.json",
      JSON.stringify({
        "webview-feature-cross-import": [
          "src/webview/features/a.ts -> src/webview/features/b.ts",
        ],
      }),
    );
    expect(lint("webview-feature-cross-import").status).toBe(0);

    write("src/webview/features/a.ts", "export const a = 1;\n");
    const r = lint("webview-feature-cross-import");
    expect(r.status).toBe(1);
    expect(r.output).toContain("stale baseline entry");
  });
});

describe("webview-core-inversion", () => {
  it("fails when webview/core imports a feature", () => {
    write("src/webview/core/c.ts", 'import "../features/f";\n');
    write("src/webview/features/f.ts", "export {};\n");
    expect(lint("webview-core-inversion").status).toBe(1);
  });

  it("allows the editorExtensions.ts composition root", () => {
    write(
      "src/webview/core/editorExtensions.ts",
      'import "../extensions/e";\n',
    );
    write("src/webview/extensions/e.ts", "export {};\n");
    expect(lint("webview-core-inversion").status).toBe(0);
  });
});

describe("layer-inversion", () => {
  it("fails when a feature imports a message handler", () => {
    write("src/features/x/a.ts", 'import "../../editor/handlers/hHandler";\n');
    write("src/editor/handlers/hHandler.ts", "export {};\n");
    expect(lint("layer-inversion").status).toBe(1);
  });

  it("fails when a service imports a feature, even type-only", () => {
    write("src/services/s.ts", 'import type { T } from "../features/x/t";\n');
    write("src/features/x/t.ts", "export type T = 1;\n");
    expect(lint("layer-inversion").status).toBe(1);
  });

  it("allows handlers to import features", () => {
    write("src/editor/handlers/hHandler.ts", 'import "../../features/x/a";\n');
    write("src/features/x/a.ts", "export {};\n");
    expect(lint("layer-inversion").status).toBe(0);
  });
});

describe("feature-barrel-self-import", () => {
  it("fails when a feature file imports its own index barrel", () => {
    write("src/features/flow/index.ts", 'export * from "./a";\n');
    write("src/features/flow/a.ts", "export const a = 1;\n");
    write("src/features/flow/b.ts", 'import { a } from "./index";\n');
    expect(lint("feature-barrel-self-import").status).toBe(1);
  });

  it("fails for a bare directory import of the same barrel", () => {
    write("src/features/flow/index.ts", "export {};\n");
    write("src/features/flow/sub/b.ts", 'import ".."; \n');
    expect(lint("feature-barrel-self-import").status).toBe(1);
  });

  it("allows importing another feature's barrel", () => {
    write("src/features/flow/index.ts", "export {};\n");
    write("src/features/other/b.ts", 'import "../flow";\n');
    expect(lint("feature-barrel-self-import").status).toBe(0);
  });
});

describe("core-graph-boundary", () => {
  it("fails when the graph core imports vscode, even type-only", () => {
    write("src/core/graph/a.ts", 'import type * as vscode from "vscode";\n');
    const r = lint("core-graph-boundary");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/core/graph/a.ts");
  });

  it("fails when the graph core imports a module outside core/graph and shared", () => {
    write("src/core/graph/a.ts", 'import type { L } from "../logger";\n');
    write("src/core/logger.ts", "export type L = 1;\n");
    const r = lint("core-graph-boundary");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/core/graph/a.ts -> src/core/logger.ts");
  });

  it("allows core/graph, shared and node built-ins", () => {
    write(
      "src/core/graph/a.ts",
      'import * as fs from "fs";\nimport { b } from "./b";\nimport type { S } from "../../shared/s";\n',
    );
    write("src/core/graph/b.ts", "export const b = 1;\n");
    write("src/shared/s.ts", "export type S = 1;\n");
    expect(lint("core-graph-boundary").status).toBe(0);
  });
});

describe("cli-boundary", () => {
  it("fails when the CLI imports vscode or a host feature", () => {
    write("src/cli/a.ts", 'import * as vscode from "vscode";\n');
    const r = lint("cli-boundary");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/cli/a.ts");
  });

  it("fails when the CLI imports outside cli, core/graph and shared", () => {
    write("src/cli/a.ts", 'import { x } from "../features/flow/x";\n');
    write("src/features/flow/x.ts", "export const x = 1;\n");
    const r = lint("cli-boundary");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/cli/a.ts -> src/features/flow/x.ts");
  });

  it("allows cli, core/graph, shared and node built-ins", () => {
    write(
      "src/cli/a.ts",
      'import * as fs from "fs";\nimport { b } from "../core/graph/b";\nimport type { S } from "../shared/s";\n',
    );
    write("src/core/graph/b.ts", "export const b = 1;\n");
    write("src/shared/s.ts", "export type S = 1;\n");
    expect(lint("cli-boundary").status).toBe(0);
  });
});

describe("handler-test-coverage", () => {
  it("fails when a handler has no test file", () => {
    write("src/editor/handlers/fooHandler.ts", "export const x = 1;\n");
    const r = lint("handler-test-coverage");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/editor/handlers/fooHandler.ts");
  });

  it("passes when a test file named after the handler exists", () => {
    write("src/editor/handlers/fooHandler.ts", "export const x = 1;\n");
    write("src/__tests__/editor/handlers/fooHandler.test.ts", "export {};\n");
    expect(lint("handler-test-coverage").status).toBe(0);
  });
});

describe("diagram-cli-seam", () => {
  it("fails when another file spawns a diagram CLI directly", () => {
    write(
      "src/features/export/render.ts",
      'export const run = () => spawnSync("mmdc", ["--version"]);\n',
    );
    const r = lint("diagram-cli-seam");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/features/export/render.ts");
    expect(r.output).toContain("diagramCli");
  });

  it("fails when another file passes draw.io to runProcess", () => {
    write(
      "src/features/export/render.ts",
      'export const run = () => runProcess("draw.io", ["--version"]);\n',
    );
    expect(lint("diagram-cli-seam").status).toBe(1);
  });

  it("allows the diagramCli seam and plain mentions of the CLIs", () => {
    write(
      "src/core/graph/diagramCli.ts",
      'export const run = () => spawn("mmdc", ["--version"]);\n',
    );
    write(
      "src/features/export/render.ts",
      'export const message = "mmdc not found";\n',
    );
    expect(lint("diagram-cli-seam").status).toBe(0);
  });
});

describe("raw-create-webview-panel", () => {
  it("fails when a host file opens a webview panel directly", () => {
    write(
      "src/editor/panel.ts",
      'export const p = vscode.window.createWebviewPanel("x", "X", 1);\n',
    );
    const r = lint("raw-create-webview-panel");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/editor/panel.ts");
    expect(r.output).toContain("flowPanel");
  });

  it("allows the flowPanel helper, test files and comments", () => {
    write(
      "src/editor/flowPanel.ts",
      'export const p = vscode.window.createWebviewPanel("x", "X", 1);\n',
    );
    write(
      "src/__tests__/panel.test.ts",
      'export const p = vscode.window.createWebviewPanel("x", "X", 1);\n',
    );
    write(
      "src/editor/commentOnly.ts",
      "// createWebviewPanel(\nexport const ok = true;\n",
    );
    expect(lint("raw-create-webview-panel").status).toBe(0);
  });

  it("fails on computed createWebviewPanel access", () => {
    write(
      "src/editor/panel.ts",
      'export const p = vscode.window["createWebviewPanel"]("x", "X", 1);\n',
    );
    expect(lint("raw-create-webview-panel").status).toBe(1);
  });
});

describe("raw-init-injection", () => {
  it("fails when a host builder stringifies init data directly", () => {
    write(
      "src/editor/panelHtml.ts",
      "export const html = `<script>window.FLOW_PANEL_INIT = ${JSON.stringify({})};</script>`;\n",
    );
    const r = lint("raw-init-injection");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/editor/panelHtml.ts");
    expect(r.output).toContain("webviewHtml");
  });

  it("allows the webviewShell init builder", () => {
    write(
      "src/editor/webviewShell.ts",
      "export const line = `window.${name} = ${JSON.stringify({})};`;\n",
    );
    expect(lint("raw-init-injection").status).toBe(0);
  });

  it("fails on computed or aliased init assignment", () => {
    write(
      "src/editor/panelHtml.ts",
      'export const line = `window["FLOW_PANEL_INIT"] = ${safeJson({})};`;\n',
    );
    const r = lint("raw-init-injection");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/editor/panelHtml.ts");
  });
});

describe("webview-html-shell", () => {
  it("fails when a host file writes a CSP tag directly", () => {
    write(
      "src/editor/panel.ts",
      'export const html = `<meta http-equiv="Content-Security-Policy" content="x">`;\n',
    );
    const r = lint("webview-html-shell");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/editor/panel.ts");
    expect(r.output).toContain("webviewShell");
  });

  it("fails when a host file defines a local nonce generator", () => {
    write("src/features/panel.ts", "function getNonce() { return ''; }\n");
    const r = lint("webview-html-shell");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/features/panel.ts");
  });

  it("allows the shell and host files that show it a nonce or CSP", () => {
    write(
      "src/editor/webviewShell.ts",
      'export const html = `<meta http-equiv="Content-Security-Policy" content="x">`;\nexport function getNonce() { return ""; }\n',
    );
    write(
      "src/features/panel.ts",
      'import { getNonce } from "../editor/webviewShell";\nexport const n = getNonce();\n',
    );
    expect(lint("webview-html-shell").status).toBe(0);
  });
});
