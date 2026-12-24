#!/usr/bin/env node

// Copies plugins/ (bundled plugin source — JSON manifests + .py scripts) into
// dist/plugins/ so it ships in the .vsix; the repo-root plugins/ folder is
// excluded by .vscodeignore and runtime code reads dist/plugins/ only (see
// src/features/plugins/index.ts's getBundledPluginsDir).

const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.join(__dirname, '..');
const SRC = path.join(REPO_ROOT, 'plugins');
const DEST = path.join(REPO_ROOT, 'dist', 'plugins');

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
      fs.chmodSync(destPath, fs.statSync(srcPath).mode);
    }
  }
}

fs.rmSync(DEST, { recursive: true, force: true });

if (!fs.existsSync(SRC)) {
  console.warn(
    '[copy-plugins-to-dist] plugins/ not found. Skipping (no bundled plugins will ship in this build).',
  );
  process.exit(0);
}

copyDir(SRC, DEST);
console.log(`[copy-plugins-to-dist] Copied ${SRC} -> ${DEST}`);
