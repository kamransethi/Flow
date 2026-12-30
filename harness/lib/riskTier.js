"use strict";
/**
 * Change risk tier and gate plan from changed paths. Tier rules and plans live
 * in harness/config/validation.json ("riskTiers"), shared with the rest of
 * the harness config. Unknown paths take the fallback tier.
 */

const { loadManifest } = require("./validation");
const { normalize } = require("./affectedTests");

function loadRiskMap(manifest = loadManifest()) {
  if (!manifest || !manifest.riskTiers) {
    throw new Error("validation manifest has no riskTiers mapping");
  }
  return manifest.riskTiers;
}

function ruleMatches(file, rule) {
  if ((rule.files || []).some((name) => file === normalize(name))) return true;
  if (
    (rule.paths || []).some((prefix) => {
      const p = normalize(prefix);
      return p.endsWith("/") ? file.startsWith(p) : file === p;
    })
  ) {
    return true;
  }
  if (
    (rule.extensions || []).some((ext) =>
      file.toLowerCase().endsWith(String(ext).toLowerCase()),
    )
  ) {
    return true;
  }
  if ((rule.suffixes || []).some((suffix) => file.endsWith(suffix)))
    return true;
  return false;
}

function classifyFile(file, manifest = loadManifest()) {
  const map = loadRiskMap(manifest);
  const normalized = normalize(file);
  for (const rule of map.rules || []) {
    if (ruleMatches(normalized, rule)) return rule.tier;
  }
  return map.fallback;
}

function tierFor(changedFiles, manifest = loadManifest()) {
  const map = loadRiskMap(manifest);
  const files = (changedFiles || []).map(normalize).filter(Boolean);
  if (files.length === 0) return map.fallback;
  const order = map.order || [];
  let highest = classifyFile(files[0], manifest);
  for (const file of files.slice(1)) {
    const tier = classifyFile(file, manifest);
    if (order.indexOf(tier) > order.indexOf(highest)) highest = tier;
  }
  return highest;
}

function planForTier(tier, manifest = loadManifest()) {
  const map = loadRiskMap(manifest);
  const plan = (map.plans || {})[tier];
  if (!Array.isArray(plan)) {
    throw new Error(`no gate plan for risk tier "${tier}"`);
  }
  return [...plan];
}

function assessRisk(changedFiles, manifest = loadManifest()) {
  const files = (changedFiles || []).map(normalize).filter(Boolean);
  const tier = tierFor(files, manifest);
  return {
    tier,
    files: files.map((file) => ({
      path: file,
      tier: classifyFile(file, manifest),
    })),
    plan: planForTier(tier, manifest),
  };
}

module.exports = {
  loadRiskMap,
  classifyFile,
  tierFor,
  planForTier,
  assessRisk,
};
