"use strict";
/**
 * scripts/lib/packaging.js — pure helpers for local .vsix packaging.
 *
 * - findForbiddenPackagedFiles: paths from `vsce ls` that must never ship
 *   (scratch output, credentials, dev/README-only files). Enforced by
 *   scripts/verify-build.js.
 * - versionsInReleases: versions of the .vsix files already under releases/,
 *   so scripts/package.js gives every local build a new version without
 *   writing the bump to package.json.
 * - VSCE_PACKAGE_FLAGS: shared repository link rewriting for every packaging
 *   path (README relative links resolve to the repository, images to raw).
 */

/** Shared repository link bases for vsce package. */
const REPO_URL = "https://github.com/kamransethi/Flow";
// Releases are cut from develop, which is the repository's only/default branch.
const BASE_CONTENT_URL = `${REPO_URL}/blob/develop`;
const BASE_IMAGES_URL = `https://raw.githubusercontent.com/kamransethi/Flow/develop`;
const VSCE_PACKAGE_FLAGS = `--no-dependencies --allow-missing-repository --baseContentUrl ${BASE_CONTENT_URL} --baseImagesUrl ${BASE_IMAGES_URL}`;

/** Paths (relative to the extension root, `/`-separated) that must not ship. */
const FORBIDDEN_PACKAGE_PATHS = [
  { pattern: /^tmp\//, reason: "job scratch output (tmp/)" },
  { pattern: /^\.tmp\//, reason: "scratch output (.tmp/)" },
  { pattern: /^test-output\//, reason: "test output" },
  { pattern: /^\.vscode-test\//, reason: "test VS Code install" },
  { pattern: /(^|\/)CREDENTIALS\.env$/, reason: "credentials" },
  { pattern: /(^|\/)\.env(\.(?!example$)[^/]+)?$/, reason: "environment file" },
  { pattern: /^\.codegraph\//, reason: "local codegraph index" },
  { pattern: /^\.vitepress\//, reason: "docs build cache" },
  { pattern: /^\.vscode\//, reason: "editor workspace config" },
  { pattern: /^media\/readme\//, reason: "README media (served from the repository)" },
  { pattern: /^media\/emoji-data\.json$/, reason: "duplicate of dist/emoji-data.json" },
  { pattern: /^(AGENTS|CONTRIBUTING|SECURITY)\.md$/, reason: "development docs" },
  { pattern: /^\.dependency-cruiser\.cjs$/, reason: "dev config" },
  { pattern: /^(opencode\.json|skills-lock\.json)$/, reason: "dev config" },
  { pattern: /^dist\/node_modules\/.*\/\.bin\//, reason: "plugin CLI shims" },
  { pattern: /^dist\/node_modules\/.*\/man\//, reason: "man pages" },
  { pattern: /^dist\/node_modules\/.*\.editorconfig$/, reason: "dev config" },
  { pattern: /^dist\/node_modules\/.*\/README\.md$/, reason: "dependency docs" },
  { pattern: /^dist\/node_modules\/.*\/package-lock\.json$/, reason: "dependency lockfile" },
  { pattern: /^dist\/node_modules\/.*\/tsconfig[^/]*\.json$/, reason: "dependency tsconfig" },
];

/** Returns `{ path, reason }` for every listed path that must not ship. */
function findForbiddenPackagedFiles(paths) {
  const found = [];
  for (const raw of paths) {
    const p = raw.trim().replace(/\\/g, "/");
    if (!p) continue;
    const rule = FORBIDDEN_PACKAGE_PATHS.find((r) => r.pattern.test(p));
    if (rule) found.push({ path: p, reason: rule.reason });
  }
  return found;
}

/**
 * Versions taken by builds under releases/: `<name>-<version>.vsix` files and
 * `v<version>` folders. `entries` are the names directly inside releases/.
 */
function versionsInReleases(entries, packageName) {
  const versions = new Set();
  const vsix = new RegExp(`^${packageName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-(\\d+\\.\\d+\\.\\d+)\\.vsix$`);
  for (const name of entries) {
    const match = vsix.exec(name) ?? /^v(\d+\.\d+\.\d+)$/.exec(name);
    if (match) versions.add(match[1]);
  }
  return versions;
}

function compareVersions(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

/**
 * An `isTaken` predicate for nextAvailableDateVersion: a candidate is taken
 * unless it is newer than every known version, so each build installs as an
 * update over the previous one.
 */
function notNewerThan(knownVersions) {
  const known = [...knownVersions].filter((v) => /^\d+\.\d+\.\d+$/.test(v));
  return (candidate) => known.some((v) => compareVersions(candidate, v) <= 0);
}

module.exports = {
  FORBIDDEN_PACKAGE_PATHS,
  REPO_URL,
  BASE_CONTENT_URL,
  BASE_IMAGES_URL,
  VSCE_PACKAGE_FLAGS,
  findForbiddenPackagedFiles,
  versionsInReleases,
  notNewerThan,
};
