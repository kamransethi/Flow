/**
 * `flow doctor` report builder and human formatter, plus the shape shared by
 * the MCP and LM surfaces. All tool detection lives in `doctorTools.ts` and
 * the same inspectCli/Chrome helpers the Settings Doctor checks use.
 */

import * as fs from "fs";
import * as path from "path";
import {
  defaultDoctorProbe,
  detectDiagramCliTool,
  detectGit,
  detectLibreOffice,
  MIN_NODE_MAJOR,
  probeFirst,
  type DoctorProbe,
  type DoctorToolReport,
} from "./doctorTools";
import { compareVersions, resolveOnPath } from "./toolProbe";
import { inspectCli, type CliStatus } from "./cliStatus";
import { findChromeExecutableCore } from "./chromeExecutable";
import { isLikelyVaultRoot } from "./vaultDetection";
import { resolveIndexedFileTypes } from "./vaultConfig";

export const DOCTOR_SCHEMA_VERSION = 1;
export const DOCTOR_DOCS_URL =
  "https://kamransethi.github.io/Flow/docs/ai/diagram-tools";
export const CLI_DOCS_URL = "https://kamransethi.github.io/Flow/docs/ai/cli";
export const GIT_DOCS_URL = "https://git-scm.com/downloads";

export type DoctorPlatform = "macos" | "windows" | "linux";
export type DoctorCheckStatus = "ok" | "warn" | "missing";

export interface DoctorReportCheck {
  id: string;
  label: string;
  core: boolean;
  status: DoctorCheckStatus;
  version?: string;
  path?: string;
  detail: string;
  enables: string;
  fix: string;
  fixes: Record<DoctorPlatform, string>;
  docsUrl?: string;
}

export interface DoctorReport {
  schemaVersion: typeof DOCTOR_SCHEMA_VERSION;
  cli: { version: string; build: string };
  platform: DoctorPlatform;
  ok: boolean;
  exitCode: 0 | 1;
  summary: {
    ok: number;
    warn: number;
    missing: number;
    coreFailures: number;
  };
  docsUrl: string;
  installer: Record<DoctorPlatform, string>;
  checks: DoctorReportCheck[];
}

export interface DoctorReportOptions {
  platform?: NodeJS.Platform;
  cliVersion?: string;
  cliBuild?: string;
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  explicitWorkspace?: string;
  probe?: DoctorProbe;
  resolvePath?: (command: string) => string | undefined;
  inspectCli?: (options: {
    platform?: NodeJS.Platform;
    env?: NodeJS.ProcessEnv;
  }) => Promise<CliStatus>;
  chromeConfiguredPath?: string;
  exists?: (file: string) => boolean;
  findChrome?: typeof findChromeExecutableCore;
}

export const DOCTOR_INSTALLER: Record<DoctorPlatform, string> = {
  macos:
    "curl -fsSL https://kamransethi.github.io/Flow/install-tools.sh | bash",
  windows: "irm https://kamransethi.github.io/Flow/install-tools.ps1 | iex",
  linux:
    "curl -fsSL https://kamransethi.github.io/Flow/install-tools.sh | bash",
};

export function doctorPlatform(
  platform: NodeJS.Platform = process.platform,
): DoctorPlatform {
  return platform === "darwin"
    ? "macos"
    : platform === "win32"
      ? "windows"
      : "linux";
}

const NPM_INSTALL = (pkg: string): Record<DoctorPlatform, string> => ({
  macos: `npm install -g ${pkg}`,
  windows: `npm install -g ${pkg}`,
  linux: `npm install -g ${pkg}`,
});

const SAME_FIX = (command: string): Record<DoctorPlatform, string> => ({
  macos: command,
  windows: command,
  linux: command,
});

interface CheckMeta {
  label: string;
  core: boolean;
  enables: string;
  fixes: Record<DoctorPlatform, string>;
  docsUrl: string;
}

const CHECK_META = {
  "flow-cli": {
    label: "Flow CLI",
    core: true,
    enables:
      "The flow command on PATH for terminals, scripts and agents (version and PATH resolution)",
    fixes: SAME_FIX(
      "In VS Code run: Flow: Install flow CLI (then open a new terminal)",
    ),
    docsUrl: CLI_DOCS_URL,
  },
  node: {
    label: "Node.js",
    core: true,
    enables:
      "Node >= 22 runs the Flow CLI launcher and npm diagram tools (mmdc, Excalidraw CLI)",
    fixes: {
      macos: "brew install node",
      windows: "winget install --id OpenJS.NodeJS.LTS -e",
      linux: "brew install node",
    },
    docsUrl: DOCTOR_DOCS_URL,
  },
  git: {
    label: "git",
    core: true,
    enables: "Save to Git, file history and shareable repo links",
    fixes: {
      macos: "brew install git",
      windows: "winget install --id Git.Git -e",
      linux: "sudo apt install git",
    },
    docsUrl: GIT_DOCS_URL,
  },
  mmdc: {
    label: "Mermaid CLI (mmdc)",
    core: false,
    enables: "Renders Mermaid diagrams to PNG/SVG/PDF from the CLI",
    fixes: NPM_INSTALL("@mermaid-js/mermaid-cli"),
    docsUrl: DOCTOR_DOCS_URL,
  },
  d2: {
    label: "D2",
    core: false,
    enables: "Renders D2 diagrams (preview, validation and SVG export)",
    fixes: {
      macos: "brew install d2",
      windows: "winget install --id Terrastruct.D2 -e --scope user",
      linux: "brew install d2",
    },
    docsUrl: DOCTOR_DOCS_URL,
  },
  dot: {
    label: "Graphviz DOT (dot)",
    core: false,
    enables:
      "Renders Graphviz DOT diagrams (preview, validation and SVG export)",
    fixes: {
      macos: "brew install graphviz",
      windows: "winget install --id Graphviz.Graphviz -e",
      linux: "brew install graphviz",
    },
    docsUrl: DOCTOR_DOCS_URL,
  },
  drawio: {
    label: "draw.io CLI",
    core: false,
    enables: "Renders draw.io diagrams to images",
    fixes: {
      macos: "brew install --cask drawio",
      windows: "winget install --id Jgraph.Draw -e",
      linux: "brew install --cask drawio",
    },
    docsUrl: DOCTOR_DOCS_URL,
  },
  excalidraw: {
    label: "Excalidraw CLI",
    core: false,
    enables: "Exports .excalidraw and Mermaid drawings to PNG/SVG",
    fixes: NPM_INSTALL("@excalidraw/cli"),
    docsUrl: DOCTOR_DOCS_URL,
  },
  libreoffice: {
    label: "LibreOffice (soffice)",
    core: false,
    enables: "PowerPoint fidelity checks and Office file workflows",
    fixes: {
      macos: "brew install --cask libreoffice",
      windows: "winget install --id TheDocumentFoundation.LibreOffice -e",
      linux: "brew install --cask libreoffice",
    },
    docsUrl: DOCTOR_DOCS_URL,
  },
  chrome: {
    label: "Chrome / Chromium / Edge",
    core: false,
    enables: "Word/PDF export and Puppeteer-based Mermaid rendering",
    fixes: {
      macos: "brew install --cask google-chrome",
      windows: "winget install --id Google.Chrome -e",
      linux: "sudo apt install chromium",
    },
    docsUrl: DOCTOR_DOCS_URL,
  },
  workspace: {
    label: "Workspace / vault",
    core: false,
    enables: "Flow vault context for flow commands run from this folder",
    fixes: SAME_FIX("Run from a Flow vault root or pass --workspace <path>"),
    docsUrl: CLI_DOCS_URL,
  },
} satisfies Record<string, CheckMeta>;

type CheckId = keyof typeof CHECK_META;

function makeCheck(
  id: CheckId,
  platform: DoctorPlatform,
  status: DoctorCheckStatus,
  detail: string,
  extra: { version?: string; path?: string } = {},
): DoctorReportCheck {
  const meta = CHECK_META[id];
  return {
    id,
    label: meta.label,
    core: meta.core,
    status,
    ...(extra.version ? { version: extra.version } : {}),
    ...(extra.path ? { path: extra.path } : {}),
    detail,
    enables: meta.enables,
    fix: meta.fixes[platform],
    fixes: { ...meta.fixes },
    docsUrl: meta.docsUrl,
  };
}

function statusOfTool(tool: DoctorToolReport): {
  status: DoctorCheckStatus;
  detail: string;
} {
  if (tool.status === "pass") {
    const label = tool.version ? `${tool.name} ${tool.version}` : tool.name;
    return {
      status: "ok",
      detail: tool.path ? `${label} at ${tool.path}` : label,
    };
  }
  return {
    status: "missing",
    detail: tool.note ?? `${tool.name} not found on PATH`,
  };
}

async function checkFlowCli(
  options: DoctorReportOptions,
  platform: DoctorPlatform,
  env: NodeJS.ProcessEnv,
  probe: DoctorProbe,
): Promise<DoctorReportCheck> {
  const inspect = options.inspectCli ?? inspectCli;
  const status = await inspect({ platform: options.platform, env });
  const resolvePath = options.resolvePath ?? resolveOnPath;
  const pathOnPath = status.onPath ? status.shimPath : resolvePath("flow");
  const ran =
    pathOnPath || status.installed
      ? probe("flow", ["--version"])
      : { found: false, output: "flow is not installed or on PATH" };
  const current = options.cliVersion ?? "0.0.0-dev";
  const resolvedPath =
    ran.resolvedPath ??
    pathOnPath ??
    (status.installed ? status.shimPath : undefined);
  if (ran.found) {
    const version = ran.version ?? current;
    if (status.installed && !status.onPath && !pathOnPath) {
      return makeCheck(
        "flow-cli",
        platform,
        "warn",
        `flow is installed at ${status.shimPath} but its folder is not on PATH`,
        { version, path: status.shimPath },
      );
    }
    if (
      current &&
      !current.startsWith("0.0.0") &&
      ran.version &&
      ran.version !== current
    ) {
      return makeCheck(
        "flow-cli",
        platform,
        "warn",
        `flow on PATH reports ${ran.version}, this CLI is ${current}`,
        { version: ran.version, path: resolvedPath },
      );
    }
    return makeCheck(
      "flow-cli",
      platform,
      "ok",
      `flow ${version} resolves on PATH at ${resolvedPath ?? "unknown path"}`,
      { version, path: resolvedPath },
    );
  }
  if (status.installed) {
    return makeCheck(
      "flow-cli",
      platform,
      "warn",
      `flow is installed at ${status.shimPath} but its folder is not on PATH`,
      { version: current, path: status.shimPath },
    );
  }
  return makeCheck(
    "flow-cli",
    platform,
    "missing",
    ran.output || "The flow CLI is not installed or on PATH",
  );
}

function checkNode(
  platform: DoctorPlatform,
  probe: DoctorProbe,
): DoctorReportCheck {
  const found = probeFirst(["node"], ["--version"], probe);
  if (!found.probe.found) {
    return makeCheck(
      "node",
      platform,
      "missing",
      found.probe.output || "node not found on PATH",
    );
  }
  const version = found.probe.version;
  const pathFound = found.probe.resolvedPath;
  if (!version) {
    return makeCheck(
      "node",
      platform,
      "warn",
      `node ran but no version was reported: ${found.probe.output}`,
      { path: pathFound },
    );
  }
  if (compareVersions(version, String(MIN_NODE_MAJOR)) < 0) {
    return makeCheck(
      "node",
      platform,
      "warn",
      `node ${version} is too old; Node >= ${MIN_NODE_MAJOR} is required`,
      { version, path: pathFound },
    );
  }
  return makeCheck(
    "node",
    platform,
    "ok",
    `node ${version}${pathFound ? ` at ${pathFound}` : ""}`,
    { version, path: pathFound },
  );
}

function checkGit(
  platform: DoctorPlatform,
  probe: DoctorProbe,
): DoctorReportCheck {
  const { tool } = detectGit(probe);
  const { status, detail } = statusOfTool(tool);
  return makeCheck("git", platform, status, detail, {
    version: tool.version,
    path: tool.path,
  });
}

function checkDiagramDescriptor(
  id: "mmdc" | "d2" | "dot" | "drawio",
  platform: DoctorPlatform,
  probe: DoctorProbe,
): DoctorReportCheck {
  const tool = detectDiagramCliTool(id, probe);
  const { status, detail } = statusOfTool(tool);
  return makeCheck(id, platform, status, detail, {
    version: tool.version,
    path: tool.path,
  });
}

function checkExcalidraw(
  platform: DoctorPlatform,
  probe: DoctorProbe,
): DoctorReportCheck {
  const found = probeFirst(["excalidraw"], ["--version"], probe);
  const tool = found.probe.found
    ? {
        name: "excalidraw",
        status: "pass" as const,
        version: found.probe.version,
        path: found.probe.resolvedPath,
      }
    : {
        name: "excalidraw",
        status: "warn" as const,
        note: found.probe.output,
      };
  const { status, detail } = statusOfTool(tool);
  return makeCheck("excalidraw", platform, status, detail, {
    version: tool.version,
    path: tool.path,
  });
}

function checkLibreOffice(
  platform: DoctorPlatform,
  platformRaw: NodeJS.Platform,
  probe: DoctorProbe,
): DoctorReportCheck {
  const tool = detectLibreOffice(probe, platformRaw);
  const { status, detail } = statusOfTool(tool);
  return makeCheck("libreoffice", platform, status, detail, {
    version: tool.version,
    path: tool.path,
  });
}

function checkChrome(
  platform: DoctorPlatform,
  platformRaw: NodeJS.Platform,
  options: DoctorReportOptions,
  probe: DoctorProbe,
): DoctorReportCheck {
  const exists = options.exists ?? ((file: string) => fs.existsSync(file));
  const finder = options.findChrome ?? findChromeExecutableCore;
  const found = finder({
    configuredPath: options.chromeConfiguredPath,
    env: options.env,
    platform: platformRaw,
  });
  if (!found.path) {
    return makeCheck(
      "chrome",
      platform,
      "missing",
      "Chrome/Chromium/Edge not found (set CHROME_PATH or flow.export.chromePath)",
    );
  }
  if (!exists(found.path)) {
    return makeCheck(
      "chrome",
      platform,
      "warn",
      `Chrome/Chromium/Edge path does not exist: ${found.path}`,
      { path: found.path },
    );
  }
  const ran = probe(found.path, ["--version"]);
  if (!ran.found) {
    return makeCheck(
      "chrome",
      platform,
      "warn",
      `Found ${found.path} but it failed to run: ${ran.output}`,
      { path: found.path },
    );
  }
  return makeCheck(
    "chrome",
    platform,
    "ok",
    `${ran.output || "Browser"}${ran.resolvedPath ? ` at ${ran.resolvedPath}` : ""}`,
    { version: ran.version, path: found.path },
  );
}

function checkWorkspace(
  platform: DoctorPlatform,
  options: DoctorReportOptions,
  env: NodeJS.ProcessEnv,
): DoctorReportCheck {
  const raw =
    options.explicitWorkspace?.trim() ||
    env.FLOW_WORKSPACE_PATH?.trim() ||
    options.cwd ||
    process.cwd();
  const target = path.resolve(options.cwd ?? process.cwd(), raw);
  let isDir: boolean;
  try {
    isDir = fs.statSync(target).isDirectory();
  } catch {
    isDir = false;
  }
  if (!isDir) {
    return makeCheck(
      "workspace",
      platform,
      "missing",
      `Workspace folder not found: ${target}`,
      { path: target },
    );
  }
  const looksLikeVault = isLikelyVaultRoot(target, {
    indexedFileTypes: resolveIndexedFileTypes(undefined),
  });
  return looksLikeVault
    ? makeCheck(
        "workspace",
        platform,
        "ok",
        `Flow vault detected at ${target}`,
        { path: target },
      )
    : makeCheck(
        "workspace",
        platform,
        "warn",
        `No Flow vault markers (.git, .vscode, .flow or indexed root files) in ${target}`,
        { path: target },
      );
}

export async function buildDoctorReport(
  options: DoctorReportOptions = {},
): Promise<DoctorReport> {
  const platformRaw = options.platform ?? process.platform;
  const platform = doctorPlatform(platformRaw);
  const env = options.env ?? process.env;
  const probe = options.probe ?? defaultDoctorProbe;
  const checks: DoctorReportCheck[] = [
    await checkFlowCli(options, platform, env, probe),
    checkNode(platform, probe),
    checkGit(platform, probe),
    checkDiagramDescriptor("mmdc", platform, probe),
    checkDiagramDescriptor("d2", platform, probe),
    checkDiagramDescriptor("dot", platform, probe),
    checkDiagramDescriptor("drawio", platform, probe),
    checkExcalidraw(platform, probe),
    checkLibreOffice(platform, platformRaw, probe),
    checkChrome(platform, platformRaw, options, probe),
    checkWorkspace(platform, options, env),
  ];
  const summary = {
    ok: checks.filter((c) => c.status === "ok").length,
    warn: checks.filter((c) => c.status === "warn").length,
    missing: checks.filter((c) => c.status === "missing").length,
    coreFailures: checks.filter((c) => c.core && c.status !== "ok").length,
  };
  const ok = summary.coreFailures === 0;
  return {
    schemaVersion: DOCTOR_SCHEMA_VERSION,
    cli: {
      version: options.cliVersion ?? "0.0.0-dev",
      build: options.cliBuild ?? "dev",
    },
    platform,
    ok,
    exitCode: ok ? 0 : 1,
    summary,
    docsUrl: DOCTOR_DOCS_URL,
    installer: { ...DOCTOR_INSTALLER },
    checks,
  };
}

function pad(value: string, width: number): string {
  return value.length >= width
    ? value
    : value + " ".repeat(width - value.length);
}

export function formatDoctorReport(report: DoctorReport): string {
  const header = `Flow doctor (schema ${report.schemaVersion}) - flow ${report.cli.version} (build ${report.cli.build}) on ${report.platform}`;
  const rows = report.checks.map((check) => {
    const found = [check.version, check.path ? `(${check.path})` : ""]
      .filter(Boolean)
      .join(" ");
    return [
      check.core ? `${check.label} *` : check.label,
      check.status,
      found || "-",
      check.enables,
      check.status === "ok" ? "-" : check.fix,
    ];
  });
  const headerRow = ["CHECK", "STATUS", "VERSION / PATH", "ENABLES", "FIX"];
  const widths = headerRow.map((cell, i) =>
    Math.max(cell.length, ...rows.map((row) => row[i].length)),
  );
  const line = (cells: string[]) =>
    cells
      .map((cell, i) => (i === cells.length - 1 ? cell : pad(cell, widths[i])))
      .join("  ")
      .trimEnd();
  const output: string[] = [header, ""];
  output.push(line(headerRow));
  output.push(widths.map((w) => "-".repeat(w)).join("  "));
  for (const row of rows) output.push(line(row));
  const notes = report.checks.filter((check) => check.status !== "ok");
  if (notes.length > 0) {
    output.push("");
    output.push("Findings:");
    for (const check of notes) {
      output.push(
        `- ${check.label}: ${check.detail}${check.core ? " (core)" : ""}`,
      );
    }
  }
  output.push("");
  output.push(
    `Summary: ${report.summary.ok} ok, ${report.summary.warn} warn, ${report.summary.missing} missing; core failures: ${report.summary.coreFailures} (exit ${report.exitCode}).`,
  );
  output.push(
    `Fix commands are for ${report.platform}; flow doctor --json includes macOS, Windows and Linux fixes.`,
  );
  output.push(`Docs: ${report.docsUrl}`);
  output.push(
    `Install diagram tools (${report.platform}): ${report.installer[report.platform]}`,
  );
  output.push(
    "* core check: a failure exits non-zero; optional tools only warn.",
  );
  return output.join("\n");
}
