#!/usr/bin/env node

// Spec 159 / ADR 0018: copies the bundled agent skills (repo-root skills/)
// into dist/skills/ so they ship in the .vsix; the repo-root skills/ folder is
// excluded by .vscodeignore and runtime code reads dist/skills/ only
// (getBundledSkillsDir in src/services/bundledSkills.ts).

const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.join(__dirname, '..');
const SRC = path.join(REPO_ROOT, 'skills');
const DEST = path.join(REPO_ROOT, 'dist', 'skills');

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(srcPath, destPath);
    else fs.copyFileSync(srcPath, destPath);
  }
}

fs.rmSync(DEST, { recursive: true, force: true });

if (!fs.existsSync(SRC)) {
  console.error('[copy-skills-to-dist] skills/ not found: the extension would ship no agent skills.');
  process.exit(1);
}

copyDir(SRC, DEST);
const count = fs.readdirSync(DEST, { withFileTypes: true }).filter((e) => e.isDirectory()).length;
console.log(`[copy-skills-to-dist] Copied ${count} skill(s) to dist/skills/`);
