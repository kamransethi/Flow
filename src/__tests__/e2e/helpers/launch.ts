import {
  _electron as electron,
  expect,
  type ElectronApplication,
  type Page,
  type Frame,
} from "@playwright/test";
import * as path from "path";
import * as fs from "fs";
import * as os from "os";
import { e2eGpuArgs, resolveE2eGpuMode } from "./gpuArgs";

/** Platform modifier key for VS Code keyboard shortcuts. */
export const MOD = process.platform === "darwin" ? "Meta" : "Control";

/** True when recording docs artifacts (env or the npm lifecycle script). */
export function isRecord(): boolean {
  return (
    process.env.RECORD_DOCS === "true" ||
    process.env.npm_lifecycle_event === "test:e2e:record"
  );
}

/** Locate the installed VS Code executable for the current OS. */
function resolveVSCodePath(): string {
  const override = process.env.FLOW_VSCODE_PATH;
  if (override) return override;
  const candidates =
    process.platform === "darwin"
      ? ["/Applications/Visual Studio Code.app/Contents/MacOS/Code"]
      : process.platform === "win32"
        ? [
            path.join(
              process.env.LOCALAPPDATA ?? "",
              "Programs",
              "Microsoft VS Code",
              "Code.exe",
            ),
            path.join(
              process.env.ProgramFiles ?? "C:\\Program Files",
              "Microsoft VS Code",
              "Code.exe",
            ),
          ]
        : [
            "/opt/vscode/code",
            "/usr/share/code/code",
            "/usr/bin/code",
            "/snap/bin/code",
          ];
  const found = candidates.find(
    (candidate) => candidate && fs.existsSync(candidate),
  );
  if (!found) {
    throw new Error(
      `VS Code not found (set FLOW_VSCODE_PATH). Tried: ${candidates.join(", ")}`,
    );
  }
  return found;
}
const EXTENSION_ROOT = process.cwd();
const FIXTURE_DIR = path.join(EXTENSION_ROOT, "src/__tests__/e2e/fixtures");
const E2E_OUT = path.join(EXTENSION_ROOT, "test-output", "e2e");
const SCREENSHOT_DIR = path.join(E2E_OUT, "screenshots");

export interface VSCodeSession {
  app: ElectronApplication;
  window: Page;
  workspaceDir: string;
  /** Capture a PNG to test-output/e2e/screenshots/ when RECORD_DOCS=true */
  screenshot: (name: string) => Promise<void>;
  teardown: (testName?: string) => Promise<void>;
}

export interface LaunchOptions {
  /** Use this prepared workspace instead of a fresh copy of the fixtures;
   * teardown leaves it in place (the caller owns it). */
  workspaceDir?: string;
  /** Extra environment for the VS Code process. */
  env?: Record<string, string>;
  /** Return as soon as the window exists: no onboarding dismissal or settle
   * waits (timing tests; the caller waits for what it needs). */
  skipSettle?: boolean;
  /** Reuse an existing user-data-dir instead of workspaceDir/.vscode-user. */
  userDataDir?: string;
  /** Pass --goto targetFile (default true); false opens the folder only. */
  openFile?: boolean;
}

export async function launchVSCode(
  fixtureName = "sample.md",
  extraSettings: Record<string, unknown> = {},
  options: LaunchOptions = {},
): Promise<VSCodeSession> {
  const ownsWorkspace = !options.workspaceDir;
  const workspaceDir =
    options.workspaceDir ?? fs.mkdtempSync(path.join(os.tmpdir(), "flow-e2e-"));

  // Copy every file in the fixtures dir to the workspace (images, md, etc.)
  if (ownsWorkspace) {
    for (const f of fs.readdirSync(FIXTURE_DIR)) {
      fs.copyFileSync(path.join(FIXTURE_DIR, f), path.join(workspaceDir, f));
    }
  }
  const targetFile = path.join(workspaceDir, fixtureName);

  const userDataDir =
    options.userDataDir ?? path.join(workspaceDir, ".vscode-user");
  const userSettingsDir = path.join(userDataDir, "User");
  fs.mkdirSync(userSettingsDir, { recursive: true });

  fs.writeFileSync(
    path.join(userSettingsDir, "settings.json"),
    JSON.stringify(
      {
        "workbench.editorAssociations": {
          "*.md": "flow.editor",
          "*.markdown": "flow.editor",
        },
        "workbench.startupEditor": "none",
        "workbench.colorTheme": "Default Dark Modern",
        "workbench.tips.enabled": false,
        // VS Code opens the Chat view in the secondary side bar by default,
        // which squeezes the editor (07-mermaid's left-aligned-card check
        // then sees no spare width to measure).
        "workbench.secondarySideBar.defaultVisibility": "hidden",
        "window.restoreWindows": "none",
        "telemetry.telemetryLevel": "off",
        "update.mode": "none",
        "extensions.autoUpdate": false,
        "github.copilot.enable": { "*": false },
        "flow.aiConnection": "ollama",
        "flow.ollamaEndpoint": "http://localhost:11434",
        "flow.ollamaModel": "llama3.2:3b",
        "flow.llmVisionProvider": "Ollama",
        "flow.ollamaImageModel": "llama3.2-vision:latest",
        ...extraSettings,
      },
      null,
      2,
    ),
  );

  const RECORD = isRecord();
  const launchTime = Date.now();
  if (RECORD) {
    const markerDir = path.join(E2E_OUT, "markers");
    fs.mkdirSync(markerDir, { recursive: true });
    fs.writeFileSync(
      path.join(markerDir, "_launch_time.json"),
      JSON.stringify({ launchTime }),
    );
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  }
  const app = await electron.launch({
    executablePath: resolveVSCodePath(),
    recordVideo: RECORD
      ? { dir: workspaceDir, size: { width: 1440, height: 900 } }
      : undefined,
    args: [
      // Linux GPU (spec 255): hardware ANGLE/EGL when a DRM render node is
      // accessible (APPSERV UHD 630 under Xvfb), SwiftShader fallback so the
      // OpenFlowKit canvas renders instead of its WebGL-off fallback
      // (spec 254). FLOW_E2E_GPU=hardware|swiftshader|off overrides.
      ...e2eGpuArgs(
        resolveE2eGpuMode(
          process.platform,
          process.env.FLOW_E2E_GPU,
          hasAccessibleRenderNode(),
        ),
      ),
      "--extensionDevelopmentPath=" + EXTENSION_ROOT,
      "--disable-extensions",
      "--disable-workspace-trust",
      "--no-sandbox",
      "--skip-welcome",
      "--skip-release-notes",
      "--disable-telemetry",
      "--disable-updates",
      "--user-data-dir=" + userDataDir,
      ...(options.openFile === false
        ? [workspaceDir]
        : [workspaceDir, "--goto", targetFile]),
    ],
    env: childEnv(options.env),
    timeout: 30_000,
  });

  const window = await app.firstWindow();
  await window.waitForLoadState("domcontentloaded");
  if (!options.skipSettle) await settleWindow(window);

  return {
    app,
    window,
    workspaceDir,
    screenshot: async (name: string) => {
      if (!isRecord()) return;
      fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
      await window.screenshot({
        path: path.join(SCREENSHOT_DIR, `${name}.png`),
        fullPage: false,
      });
    },
    teardown: async (testName?: string) => {
      const RECORD = isRecord();
      // Close app first — Playwright finalizes the .webm file on context close
      await app.close().catch(() => {});
      if (RECORD && testName) {
        const videoFiles = fs
          .readdirSync(workspaceDir)
          .filter((f) => f.endsWith(".webm"));
        if (videoFiles.length > 0) {
          const videosDir = path.join(E2E_OUT, "videos");
          fs.mkdirSync(videosDir, { recursive: true });
          fs.copyFileSync(
            path.join(workspaceDir, videoFiles[0]),
            path.join(videosDir, testName + ".webm"),
          );
        }
      }
      if (ownsWorkspace) {
        try {
          // Windows can keep handles in the temp dir briefly after VS Code exits.
          fs.rmSync(workspaceDir, {
            recursive: true,
            force: true,
            maxRetries: 20,
            retryDelay: 250,
          });
        } catch {
          // A leftover temp workspace is harmless and never fails the test.
        }
      }
    },
  };
}

/** True when a DRM render node exists and this process can open it. */
function hasAccessibleRenderNode(): boolean {
  if (process.platform !== "linux") return false;
  try {
    return fs
      .readdirSync("/dev/dri")
      .filter((name) => name.startsWith("renderD"))
      .some((name) => {
        try {
          fs.accessSync(
            path.join("/dev/dri", name),
            fs.constants.R_OK | fs.constants.W_OK,
          );
          return true;
        } catch {
          return false;
        }
      });
  } catch {
    return false;
  }
}

/** `process.env` without unset entries (Playwright's `env` wants strings). */
function definedEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value;
  }
  return env;
}

/** VS Code must launch as the app, not plain Node (ELECTRON_RUN_AS_NODE). */
function childEnv(extra?: Record<string, string>): Record<string, string> {
  const env = { ...definedEnv(), ...extra };
  delete env.ELECTRON_RUN_AS_NODE;
  return env;
}

/** Dismiss onboarding, hide toasts and wait for the editor webview. */
async function settleWindow(window: Page): Promise<void> {
  await window
    .locator(".monaco-workbench")
    .waitFor({ state: "visible", timeout: 30_000 })
    .catch(() => {});
  await window
    .locator("iframe.webview.ready")
    .first()
    .waitFor({ state: "attached", timeout: 30_000 })
    .catch(() => {});
  await dismissOnboarding(window);

  // Workbench notification toasts ("All installed extensions are temporarily
  // disabled" from --disable-extensions, sign-in prompts…) sit bottom-right
  // over the editor and intercept clicks on whatever is underneath — the
  // icon picker's Remove button, for one. No spec tests the toasts.
  await window
    .addStyleTag({
      content: ".notifications-toasts { display: none !important; }",
    })
    .catch(() => {});

  const editor = await waitForEditor(window, 30_000);
  await editor
    .locator('.flow-status-host-item[data-status-id="flow.status.graph"]')
    .waitFor({ state: "attached", timeout: 20_000 });
  await editor.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await dismissOnboarding(window);
}

async function dismissOnboarding(window: Page): Promise<void> {
  for (let i = 0; i < 8; i++) {
    const dismissed = await dismissOnboardingModal(window);
    if (!dismissed) break;
  }
}

export function getEditorFrame(window: Page) {
  return window.frameLocator("iframe.webview.ready").frameLocator("iframe");
}

export async function getEditorPage(window: Page): Promise<Frame | null> {
  for (const frame of window.frames()) {
    if (!frame.url().includes("vscode-webview")) continue;
    try {
      const hasPM = await frame.evaluate(
        () => !!document.querySelector(".ProseMirror"),
      );
      if (hasPM) return frame;
    } catch {
      // Frame evaluation failed — continue searching
    }
  }
  return null;
}

/** Poll frames until `probe` matches; condition wait with Playwright polling. */
export async function pollFrame(
  window: Page,
  probe: (frame: Frame) => Promise<boolean>,
  options: { timeout?: number; message?: string } = {},
): Promise<Frame> {
  let found: Frame | undefined;
  await expect
    .poll(
      async () => {
        for (const frame of window.frames()) {
          try {
            if (await probe(frame)) {
              found = frame;
              return true;
            }
          } catch {
            // Frame is navigating or was disposed; try the next one.
          }
        }
        return false;
      },
      { timeout: options.timeout ?? 30_000, message: options.message },
    )
    .toBe(true);
  if (!found) throw new Error(options.message ?? "Matching frame not found");
  return found;
}

export async function waitForEditor(
  window: Page,
  timeoutMs = 30000,
): Promise<Frame> {
  return pollFrame(
    window,
    async (frame) => {
      if (!frame.url().includes("vscode-webview")) return false;
      return frame.evaluate(() => !!document.querySelector(".ProseMirror"));
    },
    {
      timeout: timeoutMs,
      message:
        "Editor frame with ProseMirror not found within " + timeoutMs + "ms",
    },
  );
}

async function dismissOnboardingModal(window: Page): Promise<boolean> {
  const candidates = [
    "Continue without Signing In",
    "Continue",
    "Get Started",
    "Mark Done",
    "Skip",
  ];
  for (const text of candidates) {
    const btn = window.getByRole("button", { name: text, exact: true });
    if (await btn.isVisible().catch(() => false)) {
      await btn.click();
      await btn.waitFor({ state: "hidden", timeout: 5000 }).catch(() => {});
      return true;
    }
  }
  const closeBtn = window.locator("button.codicon-close").first();
  if (await closeBtn.isVisible().catch(() => false)) {
    await closeBtn.click();
    await closeBtn.waitFor({ state: "hidden", timeout: 5000 }).catch(() => {});
    return true;
  }
  return false;
}
