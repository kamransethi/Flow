"use strict";
/**
 * Required validation levels for a change (ADR 0022, amended by ADR 0030):
 * documentation-only changes run the documentation tier (doc lints + harness
 * Jest); any change touching code runs the always-on gate levels plus any
 * level whose path rule matches a changed file. Pure; the manifest lives in
 * harness/config/validation.json.
 */

const fs = require("fs");
const path = require("path");

const MANIFEST = path.join(__dirname, "..", "config", "validation.json");

function loadManifest(file = MANIFEST) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function isDocumentation(file, docs) {
  const normalized = String(file).replace(/\\/g, "/");
  if (
    (docs.paths || []).some(
      (p) => normalized === p || normalized.startsWith(p),
    )
  ) {
    return true;
  }
  return (docs.extensions || []).some((ext) =>
    normalized.toLowerCase().endsWith(String(ext).toLowerCase()),
  );
}

/** "documentation" when every changed file is documentation, else "full". */
function tierFor(changedFiles, manifest = loadManifest()) {
  const files = (changedFiles || []).filter(Boolean);
  if (files.length === 0) return "full";
  const docs = manifest.documentation;
  if (!docs || !Array.isArray(docs.levels) || docs.levels.length === 0) {
    return "full";
  }
  return files.every((file) => isDocumentation(file, docs))
    ? "documentation"
    : "full";
}

/** Ordered npm script names required for `changedFiles`. */
function requiredLevels(changedFiles, manifest = loadManifest()) {
  if (tierFor(changedFiles, manifest) === "documentation") {
    return [...manifest.documentation.levels];
  }
  const levels = [...manifest.always];
  for (const file of changedFiles) {
    const normalized = String(file).replace(/\\/g, "/");
    for (const rule of manifest.rules || []) {
      if (!rule.paths.some((p) => normalized === p || normalized.startsWith(p)))
        continue;
      for (const level of rule.add)
        if (!levels.includes(level)) levels.push(level);
    }
  }
  return levels;
}

module.exports = { MANIFEST, loadManifest, isDocumentation, tierFor, requiredLevels };
