// Helpers for capturing documentation screenshots from a real VS Code window.
// Used by capture.js. Not part of the extension bundle.
const { _electron: electron } = require("@playwright/test");
const { compose, TARGET, MIN_SCALE } = require("./compose");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = path.resolve(__dirname, "../..");
const VSCODE = "/Applications/Visual Studio Code.app/Contents/MacOS/Code";
const WORKSPACE_SRC = path.join(__dirname, "workspace");
const WIN = { w: 1440, h: 900, top: 34 };

async function launch(openFile, settings = {}, opts = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "flow-docs-"));
  const dir = path.join(base, "notes-project");
  fs.mkdirSync(dir);
  for (const f of fs.readdirSync(WORKSPACE_SRC)) {
    fs.copyFileSync(path.join(WORKSPACE_SRC, f), path.join(dir, f));
  }
  const userData = path.join(base, "user");
  fs.mkdirSync(path.join(userData, "User"), { recursive: true });
  fs.writeFileSync(
    path.join(userData, "User", "settings.json"),
    JSON.stringify(
      {
        "workbench.editorAssociations": {
          "*.md": "flow.editor",
        },
        "workbench.startupEditor": "none",
        "workbench.colorTheme": "Default Light Modern",
        "workbench.tips.enabled": false,
        "workbench.secondarySideBar.defaultVisibility": "hidden",
        "workbench.layoutControl.enabled": false,
        "window.restoreWindows": "none",
        "window.commandCenter": false,
        "telemetry.telemetryLevel": "off",
        "update.mode": "none",
        "extensions.autoUpdate": false,
        "editor.fontSize": 14,
        "window.title": "${activeEditorShort}${separator}${rootName}",
        "flow.spellCheck.enabled": false,
        "flow.aiConnection": "ollama",
        "flow.ollamaEndpoint": "http://127.0.0.1:11435",
        "flow.ollamaModel": "llama3.2:3b",
        "github.copilot.enable": { "*": false },
        ...settings,
      },
      null,
      2,
    ),
  );
  const app = await electron.launch({
    executablePath: VSCODE,
    args: [
      "--extensionDevelopmentPath=" + ROOT,
      "--disable-extensions",
      "--disable-workspace-trust",
      "--no-sandbox",
      "--force-device-scale-factor=2",
      "--skip-welcome",
      "--skip-release-notes",
      "--disable-telemetry",
      "--disable-updates",
      "--user-data-dir=" + userData,
      dir,
      "--goto",
      path.join(dir, openFile),
    ],
    timeout: 30000,
  });
  const win = await app.firstWindow();
  await win.waitForLoadState("domcontentloaded");
  // Keep windows narrow: the site shows shots about 784px wide, so a wide window
  // shrinks everything in it. Pass opts.w / opts.h for a group that needs more room.
  WIN.w = opts.w ?? (opts.minimal ? 880 : 1130);
  WIN.h = opts.h ?? 780;
  await app.evaluate(({ BrowserWindow }, size) => {
    const w = BrowserWindow.getAllWindows()[0];
    w.setSize(size.w, size.h);
    w.center();
  }, WIN);
  await win.waitForTimeout(5000);
  for (let i = 0; i < 6; i++) {
    let hit = false;
    for (const t of ["Continue without Signing In", "Skip", "Mark Done"]) {
      const b = win.getByRole("button", { name: t, exact: true });
      if (await b.isVisible({ timeout: 800 }).catch(() => false)) {
        await b.click();
        hit = true;
      }
    }
    if (!hit) break;
  }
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
  await win.waitForTimeout(2500);
  if (opts.minimal) {
    // Hide the Explorer and the Properties panel so the page sits centred
    // with empty margins for callout bubbles.
    const f = await editorFrame(win);
    const close = f
      .locator("text=Properties")
      .first()
      .locator("xpath=..")
      .locator("button")
      .first();
    if (await close.isVisible().catch(() => false)) await close.click();
    await win.locator(".activitybar .action-item").first().click();
    await win.waitForTimeout(1200);
  }
  const d = await win.evaluate(() => ({
    w: window.innerWidth,
    h: window.innerHeight,
    top: Math.ceil(
      document.querySelector(".part.titlebar")?.getBoundingClientRect()
        .bottom ?? 0,
    ),
  }));
  WIN.w = d.w;
  WIN.h = d.h;
  WIN.top = d.top;
  return { app, win, dir, base };
}

/** The frame that hosts the active Flow editor (ProseMirror). */
async function editorFrame(win, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    for (const f of win.frames()) {
      if (!f.url().includes("vscode-webview")) continue;
      const ok = await f
        .evaluate(() => !!document.querySelector(".ProseMirror"))
        .catch(() => false);
      if (ok) return f;
    }
    await win.waitForTimeout(400);
  }
  throw new Error("no editor frame");
}

/** Bounding box of a selector inside a frame, in window coordinates. */
async function box(frame, selector, nth = 0) {
  const loc = frame.locator(selector).nth(nth);
  await loc.waitFor({ state: "visible", timeout: 8000 });
  const b = await loc.boundingBox();
  if (!b) throw new Error("no box for " + selector);
  return b;
}

// Callouts are queued by annotate() and drawn by shot(): the real screenshot
// is cropped, framed with margins, and each bubble sits in a margin with a
// leader line to a ring around its target.
let pending = [];

async function annotate(win, items) {
  pending = items;
}

async function clearAnnotations() {
  pending = [];
}

const OUT = path.join(ROOT, "docs/site/shots");

/** Save a screenshot to docs/site/shots. clip is in window coordinates. */
async function shot(win, name, clip) {
  fs.mkdirSync(OUT, { recursive: true });
  const c = clip || { x: 0, y: WIN.top, width: WIN.w, height: WIN.h - WIN.top };
  let bounds = { x: 0, y: 0, width: WIN.w, height: WIN.h };
  if (clip && !clip.full) {
    // Keep crops inside the editor area: no activity bar, no status bar.
    bounds = await win.evaluate(() => {
      const r = document.querySelector(".part.editor")?.getBoundingClientRect();
      return r
        ? { x: r.left, y: r.top, width: r.width, height: r.height }
        : null;
    });
  }
  const x = Math.max(bounds.x, Math.floor(c.x));
  const y = Math.max(bounds.y, Math.floor(c.y));
  const cl = {
    x,
    y,
    width: Math.min(bounds.x + bounds.width - x, Math.ceil(c.width)),
    height: Math.min(bounds.y + bounds.height - y, Math.ceil(c.height)),
  };
  const raw = await win.screenshot({ clip: cl });
  const file = path.join(OUT, name + ".png");
  if (!pending.length) {
    fs.writeFileSync(file, raw);
    if (!name.endsWith("-clean") && TARGET / cl.width < MIN_SCALE)
      console.warn(`SHOT SMALL ${name}.png displays at ${Math.round((TARGET / cl.width) * 100)}%`);
  } else {
    await compose(raw, cl, pending, file);
  }
  pending = [];
  console.log("saved", name);
}

/** Resize the VS Code window mid-group (a shot that needs more or less room). */
async function resize(s, w, h = WIN.h) {
  await s.app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(size.w, size.h), { w, h });
  await s.win.waitForTimeout(1500);
  const d = await s.win.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }));
  WIN.w = d.w;
  WIN.h = d.h;
}

/** Window-coordinate box of a window-level locator. */
async function wbox(win, locator) {
  const l =
    typeof locator === "string" ? win.locator(locator).first() : locator;
  await l.waitFor({ state: "visible", timeout: 8000 });
  return l.boundingBox();
}

/** Union of several boxes plus padding, clipped to the window. */
function union(boxes, pad = 0) {
  const x1 = Math.min(...boxes.map((b) => b.x)) - pad;
  const y1 = Math.min(...boxes.map((b) => b.y)) - pad;
  const x2 = Math.max(...boxes.map((b) => b.x + b.width)) + pad;
  const y2 = Math.max(...boxes.map((b) => b.y + b.height)) + pad;
  const x = Math.max(0, x1);
  const y = Math.max(WIN.top, y1);
  return {
    x,
    y,
    width: Math.min(WIN.w, x2) - x,
    height: Math.min(WIN.h, y2) - y,
  };
}

/** Run one shot; log and continue if it fails so a group finishes. */
async function safe(name, fn) {
  try {
    await fn();
  } catch (e) {
    console.error("SHOT FAILED", name, "-", String(e.message).split("\n")[0]);
  } finally {
    pending = [];
  }
}

/** Run a command from the command palette by its title. */
async function runCommand(win, title) {
  await win.keyboard.press("Meta+Shift+P");
  await win.waitForTimeout(500);
  await win.keyboard.type(">" + title);
  await win.waitForTimeout(700);
  await win.keyboard.press("Enter");
  await win.waitForTimeout(1500);
}


/** Window-coordinate box of the first visible match in any webview frame. */
async function fbox(win, selector, scope) {
  for (let t = 0; t < 20; t++) {
    for (const fr of win.frames()) {
      if (!fr.url().includes("vscode-webview")) continue;
      if (
        scope &&
        !(await fr
          .locator(scope)
          .first()
          .isVisible()
          .catch(() => false))
      )
        continue;
      const loc = fr.locator(selector).first();
      if (await loc.isVisible().catch(() => false)) {
        const b = await loc.boundingBox();
        if (b) return b;
      }
    }
    await win.waitForTimeout(300);
  }
  throw new Error("not found: " + selector);
}

/** The editor group (tab column) that holds a point. */
async function groupAt(win, b) {
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const groups = await win.locator(".editor-group-container").all();
  for (const g of groups) {
    const r = await g.boundingBox();
    if (
      r &&
      cx >= r.x &&
      cx <= r.x + r.width &&
      cy >= r.y &&
      cy <= r.y + r.height
    )
      return r;
  }
  throw new Error("no group");
}

async function region(win, selector) {
  const b = await win.locator(selector).first().boundingBox();
  if (!b) throw new Error("no region " + selector);
  return b;
}

module.exports = {
  resize,
  fbox,
  groupAt,
  region,
  safe,
  runCommand,
  launch,
  editorFrame,
  box,
  annotate,
  clearAnnotations,
  shot,
  wbox,
  union,
  ROOT,
};
