#!/usr/bin/env node
/**
 * Cuts a release from develop: preflights the tree, docs, dependencies,
 * credentials and registry PATs; runs the full release gate; computes the
 * next date-based version; builds a VSIX for each selected product ID;
 * commits, tags, pushes develop and the tag; publishes each VSIX to the VS
 * Code Marketplace and Open VSX; and creates the GitHub Release whose
 * `release: published` event redeploys the docs site.
 *
 * Versioning is calendar-based: `YYYY.M.DNN` (e.g. `2026.9.1601`), taken from
 * today's local date. Same-day releases increment the two-digit build counter
 * — see scripts/lib/dateVersion.mjs.
 *
 * Usage:
 *   npm run release [-- [--dry-run | --gate-only] [--product-id <publisher>.<name>]...]
 *
 *   --dry-run          validate preflight, print version, commits since the
 *                      last release tag, notes, product IDs and VSIX paths;
 *                      write nothing and publish nothing.
 *   --gate-only        run the release gate and stamp this commit.
 *   --product-id <id>  repeatable set of `<publisher>.<name>` identities to
 *                      build and auto-publish in this release (omit for the
 *                      package.json identity). Example legacy ID:
 *                      `legacy-publisher.gpt-ai-markdown-editor`.
 *
 * Tokens come from CREDENTIALS.env (or the environment): per-publisher keys
 * `VSCODE_MARKETPLACE_PAT_<PUBLISHER>` / `OPEN_VSX_PAT_<PUBLISHER>` with
 * fallback to `VSCODE_MARKETPLACE_PAT` / `OPEN_VSX_PAT`. Values are only
 * passed through child-process environment variables, never logged.
 */

import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { nextAvailableDateVersion } from './lib/dateVersion.mjs';
import { cutRelease, readUnreleased, versionHeading } from './lib/changelogCut.js';
import {
  BASE_CONTENT_URL,
  BASE_IMAGES_URL,
  notNewerThan,
  VSCE_PACKAGE_FLAGS,
  versionsInReleases,
} from './lib/packaging.js';

const require = createRequire(import.meta.url);
const releaseChecks = require('./lib/releaseChecks.js');
const releaseCredentials = require('./lib/releaseCredentials.js');
const releasePlan = require('./lib/releasePlan.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const changelogPath = path.join(ROOT, 'CHANGELOG.md');
const packageJsonPath = path.join(ROOT, 'package.json');
const lockPath = path.join(ROOT, 'package-lock.json');
const CREDENTIALS_PATH = path.join(ROOT, 'CREDENTIALS.env');

const REPO_URL = 'https://github.com/kamransethi/Flow';

// The pre-push hook can idle a connection for minutes; keep SSH alive.
const SSH_KEEPALIVE = 'ssh -o ServerAliveInterval=20 -o ServerAliveCountMax=60';
// Windows system Git config defaults core.autocrlf=true; pin LF for every
// git/npm child so release commits and tests never rewrite line endings.
const LF_GIT_ENV = {
  GIT_CONFIG_COUNT: '1',
  GIT_CONFIG_KEY_0: 'core.autocrlf',
  GIT_CONFIG_VALUE_0: 'false',
};
const pushEnv = {
  ...process.env,
  ...LF_GIT_ENV,
  GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND || SSH_KEEPALIVE,
};
// Release paths require the pinned OpenFlowKit canvas bundle (spec 251).
const releaseEnv = {
  ...process.env,
  ...LF_GIT_ENV,
  FLOW_REQUIRE_OFK_CANVAS: '1',
};

const secrets = [];
const frictionNotes = [];
const followUps = [];

function recordFriction(issue, fix) {
  frictionNotes.push({ issue, fix });
}

const MARKETPLACE_QUERY_URL =
  'https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery';
const OPEN_VSX_API = 'https://open-vsx.org/api';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJson(url, options = {}, timeoutMs = 10000) {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function queryMarketplace(filterType, value) {
  const body = JSON.stringify({
    filters: [{ criteria: [{ filterType, value }], pageSize: 100 }],
    flags: 914,
  });
  const json = await fetchJson(MARKETPLACE_QUERY_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json;api-version=7.2-preview.1',
    },
    body,
  });
  return json.results?.[0]?.extensions ?? [];
}

function redact(text) {
  let out = String(text ?? '');
  for (const secret of secrets) {
    if (secret) out = out.split(secret).join('***');
  }
  return out;
}

function tail(text, lines = 25) {
  const all = redact(String(text ?? '')).trim().split(/\r?\n/).filter(Boolean);
  return all.slice(-lines).join('\n');
}

function fail(message) {
  console.error(`\n✗ ${redact(message)}`);
  process.exit(1);
}

function run(cmd, opts = {}) {
  const { quiet, ...execOpts } = opts;
  if (!quiet) console.log(`> ${cmd}`);
  return execSync(cmd, {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, ...LF_GIT_ENV },
    ...execOpts,
  });
}

function capture(cmd, opts = {}) {
  return execSync(cmd, {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...LF_GIT_ENV },
    ...opts,
  }).trim();
}

function git(args) {
  return capture(`git ${args}`);
}

let opts;
try {
  opts = releasePlan.parseReleaseArgs(process.argv.slice(2));
} catch (err) {
  fail(err.message);
}

const NOTES_ONLY = new Set(['CHANGELOG.md', 'package.json', 'package-lock.json']);

function runGate() {
  const headSha = git('rev-parse HEAD');
  const stampPath = path.resolve(ROOT, git('rev-parse --git-path flow-release-gate'));
  if (fs.existsSync(stampPath)) {
    const stamped = fs.readFileSync(stampPath, 'utf8').trim();
    let changed = null;
    try {
      changed = git(`diff --name-only ${stamped} ${headSha}`)
        .split(/\r?\n/)
        .filter(Boolean);
    } catch {
      // stamp commit unknown to this clone: run the gate
    }
    if (changed && changed.every((file) => NOTES_ONLY.has(file))) {
      console.log(
        `Gate already passed at ${stamped.slice(0, 8)}; only notes/version files differ — skipping.`,
      );
      return;
    }
  }
  console.log('Running the release gate (lint + build + unit tests + full Playwright + full E2E)...');
  try {
    run('npm run gate:release', { stdio: 'inherit', env: releaseEnv });
  } catch {
    fail('Release gate failed. Fix it and retry.');
  }
  fs.writeFileSync(stampPath, `${headSha}\n`);
}

// --- Preflight -------------------------------------------------------------

const branch = git('rev-parse --abbrev-ref HEAD');
if (branch !== 'develop') {
  fail(`Releases are cut directly from "develop"; current branch is "${branch}".`);
}

const dirty = git('status --porcelain');
if (dirty) {
  fail(`Working tree is not clean. Commit or stash changes before releasing:\n${dirty}`);
}

if (opts.gateOnly) {
  runGate();
  console.log('\n✓ Gate passed and stamped for this HEAD.');
  process.exit(0);
}

if (!opts.dryRun) {
  try {
    run('git fetch origin --tags', { stdio: 'ignore', quiet: true });
  } catch (err) {
    fail(`Could not fetch origin/tags: ${tail(`${err.stdout || ''}\n${err.stderr || ''}`)}`);
  }
  const localHead = git('rev-parse HEAD');
  const remoteHead = git('rev-parse origin/develop');
  if (localHead !== remoteHead) {
    fail(
      'Local develop is not in sync with origin/develop. Push or pull develop first, then retry the release.',
    );
  }
}

const pkgBefore = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
const previousVersion = pkgBefore.version;
let products;
try {
  products = releasePlan.selectProducts(opts.productIds, pkgBefore);
} catch (err) {
  fail(err.message);
}
for (const product of products) {
  product.primary = releasePlan.isPrimaryProduct(product, pkgBefore);
}

let changelogBefore;
let unreleasedBody;
try {
  changelogBefore = fs.readFileSync(changelogPath, 'utf8');
  unreleasedBody = readUnreleased(changelogBefore);
} catch {
  fail('Could not read CHANGELOG.md.');
}
if (unreleasedBody === null) {
  fail('Could not find a "## [Unreleased]" section in CHANGELOG.md.');
}
const emptyUnreleased =
  unreleasedBody === '_Nothing yet._' || unreleasedBody.trim() === '';
if (!opts.dryRun && emptyUnreleased) {
  fail(
    'CHANGELOG.md "## [Unreleased]" section is empty — nothing to release.\n' +
      'Draft the release notes there first (see the flow-release skill).',
  );
}

function checkDependencies() {
  for (const rel of ['node_modules/@vscode/vsce/package.json', 'node_modules/ovsx/package.json']) {
    if (!fs.existsSync(path.join(ROOT, rel))) {
      fail(`Release dependency is missing (${rel}). Run "npm ci" and retry.`);
    }
  }
  try {
    capture('npm ls --depth=0');
  } catch (err) {
    const detail = tail(`${err.stdout || ''}\n${err.stderr || ''}`);
    fail(`Dependencies are not installed/consistent; run "npm ci".${detail ? `\n${detail}` : ''}`);
  }
}

function checkGh() {
  try {
    capture('gh --version');
  } catch {
    fail(
      'GitHub CLI (gh) is not installed. Install it (https://cli.github.com/) and run "gh auth login".',
    );
  }
  try {
    capture('gh auth status');
  } catch {
    fail('GitHub CLI is not authenticated. Run "gh auth login" and retry.');
  }
}

function checkDocs() {
  try {
    capture('npm run docs:build');
    console.log('✓ Docs site builds.');
  } catch (err) {
    const detail = tail(`${err.stdout || ''}\n${err.stderr || ''}`);
    fail(`Docs site build failed; update docs before releasing.${detail ? `\n${detail}` : ''}`);
  }
  const repoSlug = REPO_URL.replace('https://github.com/', '');
  try {
    const pages = JSON.parse(capture(`gh api repos/${repoSlug}/pages`));
    if (pages.source?.branch !== 'gh-pages') {
      throw new Error(
        `expected source branch gh-pages, got ${pages.source?.branch ?? 'unknown'}`,
      );
    }
    console.log('✓ GitHub Pages serves the gh-pages branch.');
  } catch (err) {
    const detail = tail(`${err.stdout || ''}\n${err.stderr || ''}\n${err.message}`);
    fail(
      `GitHub Pages is not configured to serve gh-pages for ${repoSlug}; enable Pages from the gh-pages branch before releasing.${detail ? `\n${detail}` : ''}`,
    );
  }
}

function checkPackagingAssets(pkg) {
  const errors = releaseChecks.validateIcon(ROOT, pkg);
  const readmePath = path.join(ROOT, 'README.md');
  if (fs.existsSync(readmePath)) {
    const missing = releaseChecks.missingReadmeMedia(
      fs.readFileSync(readmePath, 'utf8'),
      ROOT,
    );
    if (missing.length > 0) {
      errors.push(
        `README.md references missing local media: ${missing.join(', ')}. The Marketplace and Open VSX listings would show broken images.`,
      );
    }
  }
  if (
    !BASE_CONTENT_URL.endsWith('/develop') ||
    !BASE_IMAGES_URL.endsWith('/develop')
  ) {
    errors.push(
      `Packaging link bases must target the release branch "develop" (got ${BASE_CONTENT_URL} and ${BASE_IMAGES_URL}).`,
    );
  }
  if (errors.length > 0) {
    fail(`Packaging preflight failed:\n- ${errors.join('\n- ')}`);
  }
  console.log('✓ Extension icon and README media checks passed.');
}

function checkGitPushAccess() {
  try {
    capture('git push --dry-run --no-verify origin develop', {
      env: pushEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    const detail = tail(`${err.stdout || ''}\n${err.stderr || ''}`);
    fail(
      'Git cannot push to origin/develop. Fix the git credentials (for example "gh auth setup-git") and retry.' +
        (detail ? `\n${detail}` : ''),
    );
  }
  console.log('✓ Git push access to origin/develop works.');
}

async function checkListingIdentity(pkg, products) {
  const nlsPath = path.join(ROOT, 'package.nls.json');
  let nls = {};
  try {
    nls = JSON.parse(fs.readFileSync(nlsPath, 'utf8'));
  } catch {
    // No localized strings file: use the raw manifest displayName.
  }
  const displayName = releaseChecks.resolveDisplayName(pkg, nls);
  if (!displayName) {
    fail('Could not resolve package.json displayName (check package.nls.json).');
  }
  const productIds = products.map((product) => product.id);
  let marketplaceExtensions;
  try {
    marketplaceExtensions = await queryMarketplace(10, displayName);
  } catch (err) {
    fail(
      `Could not verify the "${displayName}" display name on the VS Code Marketplace: ${err.message}. ` +
        'Check the Marketplace search manually, fix connectivity if needed and retry.',
    );
  }
  let openvsxExtensions = null;
  try {
    const json = await fetchJson(
      `${OPEN_VSX_API}/-/search?query=${encodeURIComponent(displayName)}&size=100`,
    );
    openvsxExtensions = json.extensions ?? [];
  } catch (err) {
    recordFriction(
      `Could not verify the "${displayName}" display name on Open VSX: ${err.message}`,
      'Check the Open VSX search for duplicate display names before the next release.',
    );
  }
  const conflicts = [
    ...releaseChecks
      .findDisplayNameConflicts(marketplaceExtensions, productIds, displayName)
      .map((conflict) => `${conflict.id} on VS Code Marketplace`),
    ...(openvsxExtensions
      ? releaseChecks
          .findDisplayNameConflicts(openvsxExtensions, productIds, displayName)
          .map((conflict) => `${conflict.id} on Open VSX`)
      : []),
  ];
  if (conflicts.length > 0) {
    fail(
      `Display name "${displayName}" is already used on the registry by ${conflicts.join(', ')}. ` +
        'VS Code Marketplace rejects duplicate display names; choose a unique displayName in package.nls.json.',
    );
  }
  console.log(
    `✓ Display name "${displayName}" has no conflicts on ${openvsxExtensions ? 'the VS Code Marketplace and Open VSX' : 'the VS Code Marketplace (Open VSX lookup failed)'}.`,
  );
}

function verifyTokens() {
  for (const product of products) {
    try {
      capture(`npx vsce verify-pat ${product.publisher}`, {
        env: { ...process.env, VSCE_PAT: product.marketplaceToken.value },
      });
    } catch (err) {
      const detail = tail(`${err.stdout || ''}\n${err.stderr || ''}`);
      fail(
        `VS Code Marketplace token ${product.marketplaceToken.key} failed verification for publisher "${product.publisher}".${detail ? `\n${detail}` : ''}`,
      );
    }
    try {
      capture(`npx ovsx verify-pat ${product.publisher}`, {
        env: { ...process.env, OVSX_PAT: product.openvsxToken.value },
      });
    } catch (err) {
      const detail = tail(`${err.stdout || ''}\n${err.stderr || ''}`);
      fail(
        `Open VSX token ${product.openvsxToken.key} failed verification for namespace "${product.publisher}".${detail ? `\n${detail}` : ''}`,
      );
    }
    console.log(
      `✓ Registry tokens verified for ${product.id} (${product.marketplaceToken.key}, ${product.openvsxToken.key}).`,
    );
  }
}

// --- Version and tag checks ------------------------------------------------

const existingTags = new Set(
  git('tag --list "v*"')
    .split(/\r?\n/)
    .map((tag) => tag.trim())
    .filter(Boolean),
);
const releasesDir = path.join(ROOT, 'releases');
const localVersions = fs.existsSync(releasesDir)
  ? versionsInReleases(fs.readdirSync(releasesDir), pkgBefore.name)
  : new Set();
const nextVersion = nextAvailableDateVersion(
  new Date(),
  notNewerThan([...[...existingTags].map((tag) => tag.slice(1)), previousVersion, ...localVersions]),
);
if (existingTags.has(`v${nextVersion}`)) {
  fail(`Tag v${nextVersion} already exists.`);
}

function commitsSinceLastRelease() {
  const tags = git('tag --merged HEAD --list "v*" --sort=-creatordate')
    .split(/\r?\n/)
    .map((t) => t.trim())
    .filter(Boolean);
  const lastTag = tags[0] || null;
  const range = lastTag ? `${lastTag}..HEAD` : 'HEAD';
  const list = git(`log --no-merges --format="%h %s" ${range}`);
  return {
    lastTag,
    commits: list ? list.split(/\r?\n/).filter(Boolean) : [],
  };
}
const commitReport = commitsSinceLastRelease();

function reportIdentities() {
  console.log('Products:');
  for (const product of products) {
    const rel = releasePlan.vsixRelativePath(nextVersion, product, Boolean(product.primary));
    console.log(`  - ${product.id}${product.primary ? ' (primary)' : ''} → ${rel}`);
  }
  console.log(
    commitReport.lastTag
      ? `\nCommits since ${commitReport.lastTag} (${commitReport.commits.length}):`
      : `\nCommits since the first commit (${commitReport.commits.length}):`,
  );
  if (commitReport.commits.length === 0) console.log('  (none)');
  else for (const line of commitReport.commits) console.log(`  ${line}`);
}

if (opts.dryRun) {
  console.log(`\nVersion: ${previousVersion} → ${nextVersion}`);
  reportIdentities();
  console.log(`\n--- DRY RUN: no files written, nothing committed, nothing published ---\n`);
  console.log(`Would release v${nextVersion} with these notes:\n`);
  console.log(
    emptyUnreleased
      ? 'CHANGELOG.md "## [Unreleased]" is empty — draft entries before releasing.'
      : unreleasedBody,
  );
  process.exit(0);
}

console.log(`\nVersion: ${previousVersion} → ${nextVersion}`);
const now = new Date();
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
  now.getDate(),
).padStart(2, '0')}`;
const cutOpts = { version: nextVersion, previousVersion, date: today, repoUrl: REPO_URL };
const finalChangelog = cutRelease(changelogBefore, cutOpts);
if (!finalChangelog.includes(versionHeading(cutOpts))) {
  fail('Internal error: CHANGELOG.md version heading does not match the bumped package.json version.');
}

for (const product of products) {
  try {
    product.marketplaceToken = releaseCredentials.resolveToken({
      product,
      registry: 'marketplace',
      env: process.env,
      filePath: CREDENTIALS_PATH,
    });
    product.openvsxToken = releaseCredentials.resolveToken({
      product,
      registry: 'openvsx',
      env: process.env,
      filePath: CREDENTIALS_PATH,
    });
  } catch (err) {
    fail(err.message);
  }
  secrets.push(product.marketplaceToken.value, product.openvsxToken.value);
}

checkDependencies();
checkPackagingAssets(pkgBefore);
checkGitPushAccess();
verifyTokens();
await checkListingIdentity(pkgBefore, products);
checkGh();
checkDocs();

// --- Gate, bump, build -----------------------------------------------------

runGate();

const packageBeforeText = fs.readFileSync(packageJsonPath, 'utf8');
const lockBeforeText = fs.readFileSync(lockPath, 'utf8');
const pkgAfter = { ...pkgBefore, version: nextVersion };
const lock = JSON.parse(lockBeforeText);
lock.version = nextVersion;
if (lock.packages?.['']) lock.packages[''].version = nextVersion;

fs.writeFileSync(packageJsonPath, `${JSON.stringify(pkgAfter, null, 2)}\n`);
fs.writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
fs.writeFileSync(changelogPath, finalChangelog);

function rollbackBump() {
  fs.writeFileSync(packageJsonPath, packageBeforeText);
  fs.writeFileSync(lockPath, lockBeforeText);
  fs.writeFileSync(changelogPath, changelogBefore);
}

function removeVersionArtifacts(version) {
  fs.rmSync(path.join(ROOT, 'releases', `v${version}`), { recursive: true, force: true });
}

function rollbackRelease(version) {
  rollbackBump();
  removeVersionArtifacts(version);
}

console.log('\nBuilding release bundles...');
try {
  run('npm run build:release', { stdio: 'inherit', env: releaseEnv });
  run('npm run prepackage:release', { stdio: 'inherit' });
} catch (err) {
  rollbackRelease(nextVersion);
  fail(`Release build failed: ${err.message}\nThe version bump and changelog cut were reverted; fix the build and re-run.`);
}

let activeTemporaryPackage = null;
function restoreActiveTemporaryPackage() {
  if (activeTemporaryPackage === null) return;
  const text = activeTemporaryPackage;
  activeTemporaryPackage = null;
  try {
    fs.writeFileSync(packageJsonPath, text);
  } catch {
    // Best effort on signal; git status shows the manifest to restore.
  }
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {
    restoreActiveTemporaryPackage();
    process.exit(128 + (signal === 'SIGINT' ? 2 : 15));
  });
}

const outputs = [];
for (const product of products) {
  const rel = releasePlan.vsixRelativePath(nextVersion, product, Boolean(product.primary));
  const abs = path.join(ROOT, rel);
  console.log(`\nPackaging ${product.id} → ${rel}...`);
  const packedBefore = fs.readFileSync(packageJsonPath, 'utf8');
  activeTemporaryPackage = packedBefore;
  let packError = null;
  try {
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(
      packageJsonPath,
      releasePlan.temporaryPackageText(packedBefore, product),
    );
    run(
      `npx vsce package ${VSCE_PACKAGE_FLAGS} --out "${abs}"`,
      { stdio: 'inherit' },
    );
  } catch (err) {
    packError = err;
  } finally {
    restoreActiveTemporaryPackage();
  }
  if (packError) {
    rollbackRelease(nextVersion);
    fail(`VSIX packaging failed for ${product.id}: ${packError.message}\nThe version bump and changelog cut were reverted.`);
  }
  if (!fs.existsSync(abs)) {
    rollbackRelease(nextVersion);
    fail(`Expected VSIX at ${abs} but it was not created; nothing was committed.`);
  }
  outputs.push({ product, rel, abs, primary: Boolean(product.primary) });
}

// --- Commit, tag, push, publish, GitHub Release ----------------------------

let committed = false;
try {
  run('git add package.json package-lock.json CHANGELOG.md', { quiet: true });
  try {
    run(`git commit -m "release: v${nextVersion}"`, { stdio: 'inherit' });
    committed = true;
    run(`git tag v${nextVersion}`, { quiet: true });
  } catch (err) {
    if (committed) {
      try {
        run('git reset --mixed HEAD~1', { quiet: true });
      } catch {
        // best effort local rollback; nothing was pushed
      }
    } else {
      try {
        run('git reset', { quiet: true });
      } catch {
        // best effort unstage
      }
    }
    throw err;
  }
} catch (err) {
  rollbackRelease(nextVersion);
  fail(
    `Could not commit/tag the release: ${err.message}\nThe version bump, changelog cut and VSIXs were reverted; fix git and retry.`,
  );
}

try {
  run('git push origin develop', { stdio: 'inherit', env: pushEnv });
  run(`git push origin v${nextVersion}`, { stdio: 'inherit', env: pushEnv });
} catch (err) {
  fail(
    `Push failed after creating local release commit/tag v${nextVersion}: ${err.message}\n` +
      `Recovery: git push origin develop && git push origin v${nextVersion}\n` +
      `Then publish the built VSIXs and create the GitHub Release manually (paths in releases/v${nextVersion}/).`,
  );
}

async function verifyMarketplaceVersion(product, version) {
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const extensions = await queryMarketplace(18, product.publisher);
      const status = releaseChecks.marketplaceVersionStatus(
        extensions,
        product.name,
        version,
      );
      if (status !== 'not yet visible') return status;
    } catch (err) {
      lastError = err.message;
    }
    if (attempt < 2) await sleep(2000);
  }
  return lastError ? `not verified (${lastError})` : 'not yet visible';
}

async function verifyOpenVsxVersion(product, version) {
  let lastStatus = null;
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(
        `${OPEN_VSX_API}/${product.publisher}/${product.name}/${version}`,
        {
          headers: { 'Cache-Control': 'no-cache' },
          signal: AbortSignal.timeout(10000),
        },
      );
      lastStatus = response.status;
      if (response.ok) {
        const json = await response.json();
        if (String(json.version) === version) return 'verified';
      }
    } catch (err) {
      lastError = err.message;
    }
    if (attempt < 2) await sleep(2000);
  }
  if (lastStatus === 404) return 'pending moderation/activation';
  return lastError ? `not verified (${lastError})` : 'not yet visible';
}

const primary = outputs.find((item) => item.primary);
if (!primary) fail('Internal error: no primary VSIX was built.');
const notesPath = path.join(ROOT, 'tmp', `release-notes-v${nextVersion}.md`);
fs.mkdirSync(path.dirname(notesPath), { recursive: true });
fs.writeFileSync(notesPath, `${unreleasedBody}\n`);

const steps = [];
for (const item of outputs) {
  steps.push({
    label: `${item.product.id} → VS Code Marketplace`,
    run: () =>
      run(`npx vsce publish --packagePath "${item.abs}" --skip-duplicate`, {
        stdio: 'inherit',
        env: { ...process.env, VSCE_PAT: item.product.marketplaceToken.value },
      }),
    retryNote: `load VSCE_PAT from CREDENTIALS.env key ${item.product.marketplaceToken.key}, then run`,
    retryCommand: `npx vsce publish --packagePath "${item.rel}" --skip-duplicate`,
  });
  steps.push({
    label: `${item.product.id} → Open VSX`,
    run: () =>
      run(`npx ovsx publish --packagePath "${item.abs}" --skip-duplicate`, {
        stdio: 'inherit',
        env: { ...process.env, OVSX_PAT: item.product.openvsxToken.value },
      }),
    retryNote: `load OVSX_PAT from CREDENTIALS.env key ${item.product.openvsxToken.key}, then run`,
    retryCommand: `npx ovsx publish --packagePath "${item.rel}" --skip-duplicate`,
  });
}
steps.push({
  label: `GitHub Release v${nextVersion}`,
  run: () =>
    run(
      `gh release create v${nextVersion} "${primary.abs}" --title "v${nextVersion}" --notes-file "${notesPath}"`,
      { stdio: 'inherit' },
    ),
  retryNote: null,
  retryCommand: `gh release create v${nextVersion} "${primary.rel}" --title "v${nextVersion}" --notes-file "tmp/release-notes-v${nextVersion}.md"`,
});

for (let index = 0; index < steps.length; index++) {
  const step = steps[index];
  console.log(`\n> ${step.label}`);
  try {
    step.run();
  } catch (err) {
    const remaining = steps.slice(index);
    fail(
      `Release v${nextVersion} stopped at: ${step.label}\n${err.message}\n` +
        `The commit and tag are pushed. Remaining commands (run from the repo root):\n` +
        remaining
          .map((entry) =>
            [entry.retryNote ? `  # ${entry.retryNote}` : null, `  ${entry.retryCommand}`]
              .filter(Boolean)
              .join('\n'),
          )
          .join('\n'),
    );
  }
}

console.log(`\n✓ Released v${nextVersion}.`);
for (const item of outputs) console.log(`  ${item.product.id}: ${item.rel}`);
console.log(
  `  GitHub Release: ${REPO_URL}/releases/tag/v${nextVersion}\n` +
    '  release-docs.yml deploys the docs site when the release is published.',
);

console.log('\nRegistry verification:');
for (const item of outputs) {
  const marketplace = await verifyMarketplaceVersion(item.product, nextVersion);
  const openvsx = await verifyOpenVsxVersion(item.product, nextVersion);
  console.log(
    `  ${item.product.id}: VS Code Marketplace ${marketplace === 'verified' ? `v${nextVersion} live` : marketplace}; Open VSX ${openvsx === 'verified' ? `v${nextVersion} live` : openvsx}`,
  );
  if (marketplace !== 'verified') {
    followUps.push(
      `VS Code Marketplace ${item.product.id}: ${marketplace}; check the listing later (validation can lag the uploaded VSIX and the public page keeps the previous version meanwhile).`,
    );
  }
  if (openvsx !== 'verified') {
    followUps.push(
      `Open VSX ${item.product.id}: ${openvsx}; check open-vsx.org later (moderation can take a few minutes) and never republish the same version.`,
    );
  }
}

const friction = frictionNotes.length
  ? frictionNotes.map((note) => note.issue).join('; ')
  : 'None.';
const improvement = frictionNotes.length
  ? frictionNotes.map((note) => note.fix).join('; ')
  : 'None.';
console.log('\nRelease retrospective:');
console.log(`  What went wrong: ${friction}`);
console.log(`  How we can improve: ${improvement}`);
if (followUps.length > 0) {
  console.log(`  Follow-up: ${followUps.join(' ')}`);
}
console.log(
  `  Harness feedback row (write to harness/state/feedback/${today}-release-v${nextVersion}.md, then commit and push):`,
);
console.log(
  `  ${releaseChecks.formatFeedbackRow({
    date: today,
    label: `release/v${nextVersion}`,
    friction,
    fix: improvement,
  })}`,
);
