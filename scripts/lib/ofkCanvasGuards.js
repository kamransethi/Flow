"use strict";
/**
 * scripts/lib/ofkCanvasGuards.js — require-mode build/package guards for the
 * pinned, external OpenFlowKit canvas bundle (spec 251).
 *
 * Release paths require the canvas (`FLOW_REQUIRE_OFK_CANVAS=1` or `--require`):
 * missing source, missing node_modules, a checkout at the wrong commit or an
 * unstamped dist/ofk-canvas fail with an actionable message. Dev mode keeps
 * skipping/informational warnings.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");

const REQUIRE_ENV = "FLOW_REQUIRE_OFK_CANVAS";
const SKIP_ENV = "FLOW_SKIP_OFK_CANVAS";
const STAMP_FILE = "flow-ofk-build.json";
const CANVAS_REL_DIR = path.join("dist", "ofk-canvas");
const FETCH_REL_DIR = path.join("tmp", "ofk-canvas-src");
const MIN_CANVAS_FILES = 100;
const MIN_CANVAS_BYTES = 1024 * 1024;

function isRequireMode(env = process.env, argv = process.argv.slice(2)) {
  return env[REQUIRE_ENV] === "1" || argv.includes("--require");
}

/** Explicit opt-out for a dev build that intentionally has no canvas (spec 254). */
function isSkipMode(env = process.env) {
  return env[SKIP_ENV] === "1";
}

function defaultCanvasSource(homedir = os.homedir()) {
  return path.join(homedir, "Documents", "GitHub", "GitHub.com", "openflowkit");
}

/**
 * OPENFLOWKIT_SRC, else the first existing candidate: this checkout's fetched
 * tmp source, the main checkout's fetched tmp source (worktrees share the
 * canonical fetch, spec 254), a sibling `openflowkit` checkout of either, then
 * the old home default (returned even when missing, for the error message).
 */
function resolveCanvasSource({
  root,
  mainRoot,
  env = process.env,
  homedir = os.homedir(),
  existsSync = fs.existsSync,
}) {
  if (env.OPENFLOWKIT_SRC) return path.resolve(env.OPENFLOWKIT_SRC);
  const roots = [...new Set([root, mainRoot].filter(Boolean))];
  const candidates = [
    ...roots.map((r) => path.join(r, FETCH_REL_DIR)),
    ...roots.map((r) => path.join(path.dirname(r), "openflowkit")),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return defaultCanvasSource(homedir);
}

/**
 * Decide whether build-ofk-canvas may run, skip or must fail.
 *
 * Spec 252: a dev build must never silently produce an extension with no
 * canvas (the Mac hand-test escape: F5 built green, canvas missing). When the
 * source is unusable, dev mode only skips when a bundle already exists in
 * dist/ofk-canvas (stale-bundle warning) or FLOW_SKIP_OFK_CANVAS=1 was set
 * explicitly; otherwise it fails with the fix. Require mode is unchanged.
 */
function evaluateCanvasBuild({
  requireMode,
  skipMode = false,
  hasExistingBundle = false,
  hasCheckout,
  hasVite,
  head,
  lockCommit,
  src,
}) {
  const unusable = (reason, fix) => {
    if (requireMode) return { status: "error", message: `${reason} ${fix}` };
    if (skipMode) {
      return {
        status: "skip",
        message: `${reason} Skipping the canvas because ${SKIP_ENV}=1.`,
      };
    }
    if (hasExistingBundle) {
      return {
        status: "skip",
        message: `${reason} Keeping the existing dist/ofk-canvas bundle, which may be stale.`,
      };
    }
    return {
      status: "error",
      message:
        `${reason} This build would ship without the OpenFlowKit canvas. ` +
        `${fix} Or set ${SKIP_ENV}=1 for a deliberate canvas-less dev build.`,
    };
  };
  if (!hasCheckout) {
    return unusable(
      `OpenFlowKit canvas source not found at ${src}.`,
      "Run npm run fetch:ofk-canvas or set OPENFLOWKIT_SRC to the pinned checkout.",
    );
  }
  if (!hasVite) {
    return unusable(
      `OpenFlowKit canvas source has no node_modules at ${src}.`,
      `Run "npm ci" in that checkout (or rerun npm run fetch:ofk-canvas).`,
    );
  }
  if (!head) {
    return requireMode
      ? {
          status: "error",
          message:
            `Could not determine the OpenFlowKit checkout HEAD at ${src}. ` +
            `Use a git checkout at the pinned commit ${lockCommit}.`,
        }
      : {
          status: "build",
          warnings: [
            `ofk-canvas: could not determine checkout HEAD in ${src}; pinned ${lockCommit.slice(0, 8)}`,
          ],
        };
  }
  if (head !== lockCommit) {
    const short = `${head.slice(0, 8)} != ${lockCommit.slice(0, 8)}`;
    return requireMode
      ? {
          status: "error",
          message:
            `OpenFlowKit canvas checkout HEAD ${short} does not match the pinned commit ${lockCommit}. ` +
            `Check out ${lockCommit} in ${src} or rerun npm run fetch:ofk-canvas.`,
        }
      : {
          status: "build",
          warnings: [
            `ofk-canvas: checkout HEAD ${head.slice(0, 8)} differs from the pinned ${lockCommit.slice(0, 8)}; stubs may not match`,
          ],
        };
  }
  return { status: "build", warnings: [] };
}

function walkFiles(dir, base = dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, base, out);
    else if (entry.isFile())
      out.push({
        relPath: path.relative(base, full).split(path.sep).join("/"),
        bytes: fs.statSync(full).size,
      });
  }
  return out;
}

/** File count and bytes of the canvas output, excluding the build stamp. */
function collectCanvasTree(dir) {
  let fileCount = 0;
  let totalBytes = 0;
  for (const file of walkFiles(dir)) {
    if (file.relPath === STAMP_FILE) continue;
    fileCount += 1;
    totalBytes += file.bytes;
  }
  return { fileCount, totalBytes };
}

function createCanvasStamp({
  dir,
  lock,
  sourceHead,
  builtAt = new Date().toISOString(),
}) {
  const { fileCount, totalBytes } = collectCanvasTree(dir);
  return {
    lockVersion: lock.version,
    lockCommit: lock.commit,
    sourceHead,
    fileCount,
    totalBytes,
    builtAt,
  };
}

function writeCanvasStamp(dir, stamp) {
  fs.writeFileSync(
    path.join(dir, STAMP_FILE),
    `${JSON.stringify(stamp, null, 2)}\n`,
    "utf8",
  );
}

function loadCanvasStamp(dir) {
  const file = path.join(dir, STAMP_FILE);
  if (!fs.existsSync(file)) return { stamp: null, error: "missing" };
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return { stamp: null, error: "invalid" };
    return { stamp: parsed, error: null };
  } catch {
    return { stamp: null, error: "invalid" };
  }
}

/** Local src/href references in index.html (relative, no scheme, no data). */
function extractLocalAssetRefs(html) {
  const refs = [];
  const re = /(?:src|href)\s*=\s*["']([^"']+)["']/gi;
  for (const match of String(html).matchAll(re)) {
    const raw = match[1].trim();
    if (!raw || raw.startsWith("#")) continue;
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith("//")) continue;
    let clean = raw.split("#")[0].split("?")[0];
    try {
      clean = decodeURIComponent(clean);
    } catch {
      // Keep the raw reference when it is not valid percent-encoding.
    }
    if (!clean) continue;
    refs.push(clean.replace(/^\.?\//, ""));
  }
  return [...new Set(refs)];
}

function verifyCanvasDist({
  root,
  lock,
  requireMode,
  minFiles = MIN_CANVAS_FILES,
  minBytes = MIN_CANVAS_BYTES,
}) {
  const dir = path.join(root, CANVAS_REL_DIR);
  const problems = [];
  const warnings = [];
  const report = (message) => {
    const line = `ofk-canvas: ${message}`;
    if (requireMode) problems.push(line);
    else warnings.push(line);
  };

  const indexPath = path.join(dir, "index.html");
  let html = null;
  if (!fs.existsSync(indexPath)) {
    report(
      `dist/ofk-canvas/index.html is missing — rebuild with npm run build:ofk-canvas (or npm run fetch:ofk-canvas first)`,
    );
  } else {
    try {
      html = fs.readFileSync(indexPath, "utf8");
    } catch (error) {
      report(`dist/ofk-canvas/index.html is unreadable (${error.message})`);
    }
  }

  const { stamp, error } = loadCanvasStamp(dir);
  if (!stamp) {
    report(
      error === "invalid"
        ? `dist/ofk-canvas/${STAMP_FILE} is not valid JSON — rebuild with npm run build:ofk-canvas`
        : `dist/ofk-canvas/${STAMP_FILE} is missing — rebuild with npm run build:ofk-canvas`,
    );
  } else {
    if (stamp.lockCommit !== lock.commit) {
      report(
        `build stamp commit ${String(stamp.lockCommit ?? "missing")} does not match the pinned ${lock.commit} — rebuild with npm run build:ofk-canvas`,
      );
    }
    if (stamp.lockVersion !== lock.version) {
      report(
        `build stamp version ${String(stamp.lockVersion ?? "missing")} does not match the pinned ${lock.version} — rebuild with npm run build:ofk-canvas`,
      );
    }
    if (
      stamp.sourceHead !== lock.commit &&
      typeof stamp.sourceHead === "string" &&
      stamp.sourceHead
    ) {
      report(
        `build stamp source HEAD ${stamp.sourceHead.slice(0, 8)} does not match the pinned ${lock.commit.slice(0, 8)} — rebuild with npm run build:ofk-canvas`,
      );
    }
    if (typeof stamp.sourceHead !== "string" || !stamp.sourceHead) {
      report(
        `build stamp has no sourceHead — rebuild with npm run build:ofk-canvas`,
      );
    }
  }

  const actual = collectCanvasTree(dir);
  const actualSane =
    actual.fileCount > minFiles && actual.totalBytes > minBytes;
  if (!actualSane) {
    report(
      `dist/ofk-canvas is incomplete (${actual.fileCount} files, ${actual.totalBytes} bytes) — rebuild with npm run build:ofk-canvas`,
    );
  }
  if (stamp) {
    if (
      typeof stamp.fileCount !== "number" ||
      typeof stamp.totalBytes !== "number" ||
      stamp.fileCount <= minFiles ||
      stamp.totalBytes <= minBytes
    ) {
      report(
        `build stamp file count/bytes look trivial (${String(stamp.fileCount)} files, ${String(stamp.totalBytes)} bytes) — rebuild with npm run build:ofk-canvas`,
      );
    } else if (
      stamp.fileCount !== actual.fileCount ||
      stamp.totalBytes !== actual.totalBytes
    ) {
      report(
        `dist/ofk-canvas (${actual.fileCount} files, ${actual.totalBytes} bytes) does not match its build stamp (${stamp.fileCount} files, ${stamp.totalBytes} bytes) — rebuild with npm run build:ofk-canvas`,
      );
    }
  }

  const refs = html ? extractLocalAssetRefs(html) : [];
  for (const ref of refs) {
    const target = path.resolve(dir, ref);
    const inside = target === dir || target.startsWith(`${dir}${path.sep}`);
    if (!inside || !fs.existsSync(target)) {
      report(
        `index.html references missing asset ${ref} — rebuild with npm run build:ofk-canvas`,
      );
    }
  }

  return { problems, warnings, refs };
}

function normalizePackagedPath(line) {
  return String(line).trim().replace(/\\/g, "/").replace(/^\.\//, "");
}

function canvasPackagedRequirements(refs = []) {
  return [
    "dist/ofk-canvas/index.html",
    `dist/ofk-canvas/${STAMP_FILE}`,
    ...refs.map((ref) => `dist/ofk-canvas/${ref}`),
  ];
}

function missingCanvasPackagedFiles({ listingLines = [], refs = [] }) {
  const listed = new Set(
    listingLines.map(normalizePackagedPath).filter(Boolean),
  );
  return canvasPackagedRequirements(refs).filter((req) => !listed.has(req));
}

function verifyCanvasPackagedFiles({
  listingLines = [],
  canvasDir,
  requireMode,
}) {
  const indexPath = path.join(canvasDir, "index.html");
  let refs = [];
  if (fs.existsSync(indexPath)) {
    refs = extractLocalAssetRefs(fs.readFileSync(indexPath, "utf8"));
  }
  const missing = missingCanvasPackagedFiles({ listingLines, refs });
  if (requireMode) {
    return {
      problems: missing.map(
        (file) =>
          `vsce listing is missing ${file} — rebuild with npm run build:release (requires the pinned OpenFlowKit checkout)`,
      ),
      warnings: [],
    };
  }
  return {
    problems: [],
    warnings: missing.map(
      (file) =>
        `ofk-canvas: the .vsix listing is missing ${file} — release builds require the canvas bundle`,
    ),
  };
}

/** Pure decision for scripts/fetch-ofk-canvas-src.js (unit-tested). */
function decideCanvasFetch({
  targetExists,
  isEmptyDir = false,
  isGitRepo = false,
  head = null,
  dirty = false,
  hasVite = false,
  lockCommit,
}) {
  if (!targetExists || (!isGitRepo && isEmptyDir)) return { action: "clone" };
  if (!isGitRepo) {
    return {
      action: "refuse",
      reason:
        "the target exists and is not a git checkout; refusing to clobber it",
    };
  }
  if (dirty) {
    return {
      action: "refuse",
      reason:
        "the existing checkout has uncommitted changes; commit, stash or remove it first",
    };
  }
  if (head !== lockCommit) {
    return {
      action: "refuse",
      reason: `the existing checkout is at ${head || "an unknown commit"}, not the pinned ${lockCommit}; refusing to overwrite it`,
    };
  }
  if (!hasVite) return { action: "install" };
  return { action: "noop" };
}

module.exports = {
  REQUIRE_ENV,
  SKIP_ENV,
  STAMP_FILE,
  CANVAS_REL_DIR,
  FETCH_REL_DIR,
  MIN_CANVAS_FILES,
  MIN_CANVAS_BYTES,
  isRequireMode,
  isSkipMode,
  defaultCanvasSource,
  resolveCanvasSource,
  evaluateCanvasBuild,
  collectCanvasTree,
  createCanvasStamp,
  writeCanvasStamp,
  loadCanvasStamp,
  extractLocalAssetRefs,
  verifyCanvasDist,
  canvasPackagedRequirements,
  missingCanvasPackagedFiles,
  verifyCanvasPackagedFiles,
  decideCanvasFetch,
};
