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
 *   npm run release [-- [--dry-run | --gate-only] [--no-github-release] [--product-id <publisher>.<name>]...]
 *
 *   --dry-run          validate preflight, print version, commits since the
 *                      last release tag, notes, product IDs and VSIX paths;
 *                      write nothing and publish nothing.
 *   --gate-only        run the release gate and stamp this commit.
 *   --no-github-release publish the VSIXs to the registries but skip creating
 *                      the GitHub Release (and so skip the docs site deploy).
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
import { notNewerThan, VSCE_PACKAGE_FLAGS, versionsInReleases } from './lib/packaging.js';

const require = createRequire(import.meta.url);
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
const pushEnv = {
  ...process.env,
  GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND || SSH_KEEPALIVE,
};

const secrets = [];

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
  return execSync(cmd, { cwd: ROOT, encoding: 'utf8', ...execOpts });
}

function capture(cmd, opts = {}) {
  return execSync(cmd, {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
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
    run('npm run gate:release', { stdio: 'inherit' });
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

checkGh();
checkDependencies();
checkDocs();
verifyTokens();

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
  run('npm run build:release', { stdio: 'inherit' });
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
if (!opts.skipGithubRelease) {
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
}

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
if (opts.skipGithubRelease) {
  console.log(
    '  GitHub Release skipped (--no-github-release); docs site was not deployed.',
  );
} else {
  console.log(
    `  GitHub Release: ${REPO_URL}/releases/tag/v${nextVersion}\n` +
      '  release-docs.yml will deploy the docs site when the release is published.',
  );
}
