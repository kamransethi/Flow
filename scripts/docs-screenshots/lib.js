// Helpers for capturing docs-site screenshots and short demo videos from the
// flow-feature-tour workspace in a real VS Code window.
// Requires: npm run build:debug, VS Code, and ffmpeg on PATH.
const { _electron: electron } = require("@playwright/test");
const { execFileSync, spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = path.resolve(__dirname, "../..");
const MOD = process.platform === "darwin" ? "Meta" : "Control";
const SITE = path.join(ROOT, "docs/site");
const SHOTS = path.join(SITE, "shots");
const LANDING = path.join(SITE, "public/landing");

function findFeatureTour() {
  const override = process.env.FLOW_FEATURE_TOUR_ROOT?.trim();
  if (override) return override;
  let current = ROOT;
  for (;;) {
    const candidate = path.join(path.dirname(current), "flow-feature-tour");
    if (
      fs.existsSync(
        path.join(candidate, "01_writing", "01_welcome_to_flow.md"),
      )
    ) {
      return candidate;
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  throw new Error(
    'flow-feature-tour checkout not found beside this repository. Clone https://github.com/kamransethi/flow-feature-tour or set FLOW_FEATURE_TOUR_ROOT.',
  );
}

function findVSCode() {
  const override = process.env.FLOW_VSCODE_PATH?.trim();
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
        : ["/usr/share/code/code", "/usr/bin/code", "/snap/bin/code"];
  const found = candidates.find((c) => c && fs.existsSync(c));
  if (!found) {
    throw new Error(
      `VS Code not found (set FLOW_VSCODE_PATH). Tried: ${candidates.join(", ")}`,
    );
  }
  return found;
}

function childEnv() {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value;
  }
  delete env.ELECTRON_RUN_AS_NODE;
  return env;
}

function ffmpegAvailable() {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function requireFfmpeg() {
  if (!ffmpegAvailable()) {
    throw new Error(
      "ffmpeg is required to write site media (webp images and mp4 videos). Install ffmpeg and put it on PATH.",
    );
  }
}

/** Write a PNG buffer as a webp, optionally downscaling to maxWidth. */
function saveWebp(buffer, outPath, { maxWidth = 1600, quality = 86 } = {}) {
  requireFfmpeg();
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const tmp = `${outPath}.${process.pid}.png`;
  fs.writeFileSync(tmp, buffer);
  try {
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-loglevel",
        "error",
        "-i",
        tmp,
        "-vf",
        `scale='min(iw,${maxWidth})':-2:flags=lanczos`,
        "-c:v",
        "libwebp",
        "-quality",
        String(quality),
        "-compression_level",
        "6",
        outPath,
      ],
      { stdio: ["ignore", "ignore", "pipe"] },
    );
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  console.log("wrote", path.relative(ROOT, outPath));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function probeFrame(frame, probe, timeoutMs = 2500) {
  let timer;
  try {
    return await Promise.race([
      probe(frame),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("frame probe timed out")),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function findFrame(win, probe, timeoutMs = 25_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const frame of win.frames()) {
      if (!frame.url().includes("vscode-webview")) continue;
      try {
        if (await probeFrame(frame, probe)) return frame;
      } catch {
        // Frame is navigating or not ours.
      }
    }
    await sleep(350);
  }
  throw new Error(`No matching webview frame within ${timeoutMs}ms`);
}

async function editorFrame(win, marker, timeoutMs = 30_000) {
  return findFrame(
    win,
    (frame) =>
      frame.evaluate(
        (text) => {
          const el = document.querySelector(".tiptap.ProseMirror");
          if (!el || !el.getClientRects().length) return false;
          return !text || !!el.textContent?.includes(text);
        },
        marker ?? "",
      ),
    timeoutMs,
  );
}

async function closeOnboarding(win) {
  for (let i = 0; i < 8; i++) {
    let dismissed = false;
    for (const text of [
      "Continue without Signing In",
      "Continue",
      "Get Started",
      "Mark Done",
      "Skip",
    ]) {
      const button = win.getByRole("button", { name: text, exact: true });
      if (await button.isVisible({ timeout: 350 }).catch(() => false)) {
        await button.click().catch(() => {});
        dismissed = true;
        break;
      }
    }
    if (!dismissed) break;
    await sleep(400);
  }
}

async function closeActiveTab(win) {
  const tab = win.locator(".tabs-container .tab.active").first();
  const close = tab.locator(".tab-actions .codicon-close, .codicon-close").first();
  if ((await close.count()) > 0) {
    await tab.hover({ timeout: 3000 }).catch(() => {});
    await close.click({ timeout: 3000 }).catch(() => {});
  } else {
    await win.keyboard.press(`${MOD}+w`);
  }
  await sleep(400);
  const dialog = win.locator(".monaco-dialog-box").first();
  if (await dialog.isVisible({ timeout: 300 }).catch(() => false)) {
    const dontSave = dialog
      .getByRole("button", { name: /Don't Save|Don’t Save/i })
      .first();
    if (await dontSave.isVisible({ timeout: 300 }).catch(() => false)) {
      await dontSave.click().catch(() => {});
    } else {
      await win.keyboard.press("Escape").catch(() => {});
    }
  }
}

async function runCommand(win, title) {
  await win.keyboard.press(`${MOD}+Shift+P`);
  await sleep(400);
  await win.keyboard.type(title);
  await sleep(600);
  await win.keyboard.press("Enter");
  await sleep(1200);
}

async function openFile(win, relPath, { marker, timeoutMs = 30_000 } = {}) {
  const fileName = relPath.split("/").pop();
  await win.keyboard.press(`${MOD}+p`);
  const input = win.locator(".quick-input-widget input").first();
  await input.waitFor({ state: "visible", timeout: 5000 });
  await input.fill(relPath);
  await win
    .locator(".quick-input-list .monaco-list-row", { hasText: fileName })
    .first()
    .waitFor({ state: "visible", timeout: 15_000 });
  await win.keyboard.press("Enter");
  await win
    .locator(".tabs-container .tab.active", { hasText: fileName })
    .first()
    .waitFor({ state: "visible", timeout: 15_000 });
  await sleep(800);
  if (marker !== undefined) {
    return editorFrame(win, marker, timeoutMs);
  }
  return null;
}

async function launch(options = {}) {
  const {
    openFile: initialFile = "01_writing/01_welcome_to_flow.md",
    settings = {},
    width = 1440,
    height = 900,
    deviceScaleFactor = 2,
  } = options;
  const tour = findFeatureTour();
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "flow-site-"));
  const dir = path.join(base, "flow-tour");
  fs.cpSync(tour, dir, {
    recursive: true,
    filter: (src) => !src.split(path.sep).includes(".git"),
  });
  const userData = path.join(base, "user");
  fs.mkdirSync(path.join(userData, "User"), { recursive: true });
  fs.writeFileSync(
    path.join(userData, "User", "settings.json"),
    JSON.stringify(
      {
        "workbench.editorAssociations": {
          "*.md": "flow.editor",
          "*.markdown": "flow.editor",
        },
        "workbench.startupEditor": "none",
        "workbench.colorTheme": "Default Dark Modern",
        "workbench.tips.enabled": false,
        "workbench.secondarySideBar.defaultVisibility": "hidden",
        "window.restoreWindows": "none",
        "window.commandCenter": false,
        "telemetry.telemetryLevel": "off",
        "update.mode": "none",
        "extensions.autoUpdate": false,
        "github.copilot.enable": { "*": false },
        "flow.aiConnection": "disabled",
        "flow.theme": "dark",
        "flow.themePreset": "cupertino-crisp",
        "flow.spellCheck.enabled": false,
        "flow.showSelectionToolbar": true,
        ...settings,
      },
      null,
      2,
    ),
  );
  const launchedAt = Date.now();
  const app = await electron.launch({
    executablePath: findVSCode(),
    args: [
      "--extensionDevelopmentPath=" + ROOT,
      "--disable-extensions",
      "--disable-workspace-trust",
      "--no-sandbox",
      `--force-device-scale-factor=${deviceScaleFactor}`,
      "--skip-welcome",
      "--skip-release-notes",
      "--disable-telemetry",
      "--disable-updates",
      "--user-data-dir=" + userData,
      dir,
      "--goto",
      path.join(dir, initialFile),
    ],
    env: childEnv(),
    timeout: 30_000,
  });
  let win;
  try {
    win = await app.firstWindow();
    await win.waitForLoadState("domcontentloaded", { timeout: 10_000 }).catch(() => {});
  } catch (error) {
    await app.close().catch(() => {});
    throw error;
  }
  await sleep(3000);
  await closeOnboarding(win);
  await win
    .addStyleTag({
      content:
        ".notifications-toasts{display:none!important}.notification-toast-container{display:none!important}.activitybar .badge,.activitybar .badge-content{display:none!important}",
    })
    .catch(() => {});
  await win
    .locator("iframe.webview.ready")
    .first()
    .waitFor({ state: "attached", timeout: 25000 })
    .catch(() => {});
  await app.evaluate(
    ({ BrowserWindow }, size) => {
      const w = BrowserWindow.getAllWindows()[0];
      w.setSize(size.width, size.height);
      w.center();
    },
    { width, height },
  );
  await sleep(4500);
  const metrics = await win.evaluate(() => ({
    w: window.innerWidth,
    h: window.innerHeight,
    top: Math.ceil(
      document.querySelector(".part.titlebar")?.getBoundingClientRect()
        .bottom ?? 0,
    ),
  }));
  const session = {
    app,
    win,
    dir,
    base,
    launchedAt,
    top: metrics.top,
    width: metrics.w,
    height: metrics.h,
    async close() {
      await app.close().catch(() => {});
      setTimeout(() => {
        try {
          fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
        } catch {
          // A leftover temp workspace is harmless.
        }
      }, 1500).unref();
    },
    clip() {
      return {
        x: 0,
        y: session.top,
        width: session.width,
        height: session.height - session.top,
      };
    },
    async shot(relBase, opts = {}) {
      const outPath = path.isAbsolute(relBase)
        ? relBase
        : path.join(
            relBase.startsWith("landing/")
              ? LANDING
              : relBase.startsWith("shots/")
                ? SHOTS
                : SITE,
            relBase.replace(/^landing\//, "").replace(/^shots\//, ""),
          );
      const raw = await win.screenshot({
        clip: opts.clip ?? session.clip(),
        fullPage: false,
      });
      saveWebp(raw, outPath, opts);
      return outPath;
    },
  };
  return session;
}

/** Internal frame sleep helpers re-exported for capture groups. */
async function scrollTo(frame, selector, { nth = 0, block = "center" } = {}) {
  const loc = frame.locator(selector).nth(nth);
  await loc.waitFor({ state: "visible", timeout: 25_000 });
  await loc.evaluate((el, b) => el.scrollIntoView({ block: b }), block);
  await sleep(500);
  return loc;
}

/** Place the VS Code window at the screen origin on top, ready for gdigrab. */
async function prepareVideoWindow(session) {
  await session.app.evaluate(
    ({ BrowserWindow }, size) => {
      const w = BrowserWindow.getAllWindows()[0];
      w.setBounds({ x: 0, y: 0, width: size.width, height: size.height });
      w.setAlwaysOnTop(true, "screen-saver");
      w.show();
      w.focus();
    },
    { width: session.width, height: session.height },
  );
  await sleep(800);
}

/**
 * Record the VS Code window from the desktop with ffmpeg gdigrab (Windows).
 * The window must be at 0,0 and on top (prepareVideoWindow).
 */
function startGdigrab(session, rawPath) {
  if (process.platform !== "win32") {
    throw new Error(
      "Video capture uses ffmpeg gdigrab on Windows. Capture on a Windows machine or replace these clips by hand.",
    );
  }
  requireFfmpeg();
  fs.mkdirSync(path.dirname(rawPath), { recursive: true });
  const proc = spawn(
    "ffmpeg",
    [
      "-y",
      "-loglevel",
      "error",
      "-f",
      "gdigrab",
      "-framerate",
      "30",
      "-offset_x",
      "0",
      "-offset_y",
      "0",
      "-video_size",
      `${session.width}x${session.height}`,
      "-i",
      "desktop",
      "-vf",
      "format=yuv420p",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-crf",
      "16",
      "-pix_fmt",
      "yuv420p",
      "-an",
      rawPath,
    ],
    { stdio: ["pipe", "ignore", "pipe"] },
  );
  let stderr = "";
  proc.stderr.on("data", (chunk) => (stderr += chunk.toString()));
  const closed = new Promise((resolve, reject) => {
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code === 0 || code === 255) resolve();
      else reject(new Error(`gdigrab exited with ${code}: ${stderr.trim()}`));
    });
  });
  return {
    startedAt: Date.now(),
    async stop() {
      try {
        proc.stdin.write("q");
      } catch {
        // already closing
      }
      await closed;
    },
  };
}

/** Cut a gdigrab recording into an mp4 clip and optional poster webp. */
function finalizeVideo({
  raw,
  outPath,
  posterPath,
  startSec,
  durationSec,
  topPx = 0,
  width = 1280,
}) {
  requireFfmpeg();
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const fadeOut = Math.max(0, durationSec - 0.25);
  const vf = [
    `crop=iw:ih-${topPx}:0:${topPx}`,
    `scale=${width}:-2:flags=lanczos`,
    "fps=24",
    `fade=t=in:st=0:d=0.25:color=0x0a0a0c`,
    `fade=t=out:st=${fadeOut.toFixed(2)}:d=0.25:color=0x0a0a0c`,
  ].join(",");
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-loglevel",
      "error",
      "-ss",
      String(startSec),
      "-t",
      String(durationSec),
      "-i",
      raw,
      "-vf",
      vf,
      "-an",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      "26",
      "-preset",
      "slow",
      "-movflags",
      "+faststart",
      outPath,
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  console.log("wrote", path.relative(ROOT, outPath));
  if (posterPath) {
    const posterTmp = `${posterPath}.${process.pid}.png`;
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-loglevel",
        "error",
        "-ss",
        String(startSec + Math.min(durationSec / 2, 2)),
        "-i",
        raw,
        "-frames:v",
        "1",
        "-vf",
        `crop=iw:ih-${topPx}:0:${topPx},scale=${width}:-2:flags=lanczos`,
        posterTmp,
      ],
      { stdio: ["ignore", "ignore", "pipe"] },
    );
    try {
      saveWebp(fs.readFileSync(posterTmp), posterPath, {
        maxWidth: width,
        quality: 86,
      });
    } finally {
      fs.rmSync(posterTmp, { force: true });
    }
  }
}

module.exports = {
  ROOT,
  MOD,
  SHOTS,
  LANDING,
  launch,
  findFrame,
  editorFrame,
  openFile,
  runCommand,
  closeActiveTab,
  scrollTo,
  saveWebp,
  prepareVideoWindow,
  startGdigrab,
  finalizeVideo,
  findFeatureTour,
  sleep,
};
