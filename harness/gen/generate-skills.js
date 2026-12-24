#!/usr/bin/env node

// Spec 159 / ADR 0018: rewrites the generated blocks of the bundled skills
// (`skills/<name>/SKILL.md`, between `<!-- BEGIN GENERATED <id> … -->` and
// `<!-- END GENERATED <id> -->`) from `src/services/markdownSyntax/skillSections.ts`,
// then refreshes the repo's own installed copies in `.opencode/skills/<name>/`
// (only those that still carry the generated-by marker).
//
//   npm run generate:skills            write
//   npm run generate:skills -- --check exit 1 if anything is stale, write nothing
//
// The TypeScript sources are bundled in memory with esbuild, so the script
// uses exactly the code the extension ships.

"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const esbuild = require("esbuild");

const ROOT = path.join(__dirname, "..", "..");
const SKILLS_DIR = path.join(ROOT, "skills");
const INSTALLED_DIR = path.join(ROOT, ".opencode", "skills");
const CHECK = process.argv.includes("--check");

function loadSkillModules() {
  const result = esbuild.buildSync({
    stdin: {
      contents: [
        'export * from "./src/services/markdownSyntax/skillSections";',
        'export * from "./src/services/bundledSkills";',
      ].join("\n"),
      resolveDir: ROOT,
      loader: "ts",
    },
    bundle: true,
    platform: "node",
    format: "cjs",
    write: false,
    logLevel: "silent",
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-generate-skills-"));
  const file = path.join(dir, "skills.cjs");
  try {
    fs.writeFileSync(file, result.outputFiles[0].text);
    return require(file);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function readTree(root, dir = "", out = new Map()) {
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const rel = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) readTree(root, rel, out);
    else if (entry.isFile()) out.set(rel, fs.readFileSync(path.join(root, rel), "utf8"));
  }
  return out;
}

function readOptional(file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
}

async function main() {
  const lib = loadSkillModules();
  const stale = [];

  for (const [name, generators] of Object.entries(lib.SKILL_SECTION_GENERATORS)) {
    const file = path.join(SKILLS_DIR, name, "SKILL.md");
    const source = fs.readFileSync(file, "utf8");
    const filled = lib.fillGeneratedSections(source, generators);
    if (filled === source) continue;
    stale.push(path.relative(ROOT, file));
    if (!CHECK) fs.writeFileSync(file, filled);
  }

  const version = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version;
  for (const entry of fs.readdirSync(SKILLS_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    const skill = lib.parseBundledSkill(entry.name, readTree(path.join(SKILLS_DIR, entry.name)));
    const installDir = path.join(INSTALLED_DIR, skill.name);
    const state = await lib.classifyInstalledSkill(skill, async (rel) =>
      readOptional(path.join(installDir, rel)),
    );
    // Create missing copies and refresh generated ones that are stale; leave
    // hand-written copies alone.
    if (state === "current" || state === "user-owned") continue;
    stale.push(path.relative(ROOT, installDir));
    if (CHECK) continue;
    for (const out of lib.renderSkillFiles(skill, version)) {
      const target = path.join(installDir, ...out.path.split("/"));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, out.content);
    }
  }

  if (stale.length === 0) {
    console.log("[generate-skills] Bundled skills are up to date.");
    return;
  }
  if (CHECK) {
    console.error(`[generate-skills] Stale: ${stale.join(", ")}. Run npm run generate:skills.`);
    process.exit(1);
  }
  console.log(`[generate-skills] Updated ${stale.join(", ")}`);
}

main().catch((err) => {
  console.error(`[generate-skills] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
