"use strict";
/**
 * Maps changed paths to affected Jest suites and Playwright/E2E specs.
 * Imports drive Jest/helper mapping; path rules cover specs, snapshots and
 * bundled surfaces. Anything that cannot be mapped with confidence falls back
 * to the full suite for that runner. Configuration lives in
 * harness/config/validation.json under "affectedTests".
 */

const fs = require("fs");
const path = require("path");
const ts = require("typescript");
const { loadManifest, isDocumentation } = require("./validation");

const ASSET_SPEC =
  /\.(?:css|less|scss|sass|svg|png|jpe?g|gif|webp|ico|html?|wasm|pdf|woff2?|ttf|eot|mp4|webm|zip)$/i;

const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "out",
  "build",
  "coverage",
  "test-output",
  "test-results",
  "playwright-report",
  ".vscode-test",
  "tmp",
  ".tmp",
  "vendor",
  "releases",
  ".codegraph",
  ".opencode",
]);

function normalize(file) {
  return String(file || "")
    .replace(/\\/g, "/")
    .replace(/^\.\//, "");
}

function loadConfig(manifest = loadManifest()) {
  if (!manifest || !manifest.affectedTests) {
    throw new Error("validation manifest has no affectedTests mapping");
  }
  return manifest.affectedTests;
}

function underRoots(file, roots) {
  return (roots || []).some((prefix) => {
    const root = normalize(prefix);
    return root.endsWith("/") ? file.startsWith(root) : file === root;
  });
}

function hasSuffix(file, suffixes) {
  return (suffixes || []).some((suffix) => file.endsWith(suffix));
}

function isJestSuite(file, config) {
  const cfg = config.jest || {};
  return (
    underRoots(file, cfg.roots) &&
    hasSuffix(file, cfg.suffixes) &&
    !hasSuffix(file, cfg.ignoreSuffixes)
  );
}

function isPlaywrightSpec(file, config) {
  const cfg = config.playwright || {};
  return underRoots(file, cfg.roots) && hasSuffix(file, cfg.suffixes);
}

function isE2eSpec(file, config) {
  const cfg = config.e2e || {};
  return underRoots(file, cfg.roots) && hasSuffix(file, cfg.suffixes);
}

function walk(root, relDir, out) {
  const abs = path.join(root, relDir);
  let entries;
  try {
    entries = fs.readdirSync(abs, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      walk(root, `${relDir}${entry.name}/`, out);
    } else if (entry.isFile()) {
      out.push(normalize(`${relDir}${entry.name}`));
    }
  }
}

function topRoots(config) {
  const all = [
    ...(config.jest?.roots || []),
    ...(config.playwright?.roots || []),
    ...(config.e2e?.roots || []),
    ...(config.graphRoots || []),
  ].map((r) => normalize(r));
  const unique = [...new Set(all)];
  return unique.filter(
    (r) => !unique.some((other) => other !== r && r.startsWith(other)),
  );
}

function listFiles(root, config) {
  const out = [];
  for (const relDir of topRoots(config)) {
    walk(root, relDir.endsWith("/") ? relDir : `${relDir}/`, out);
  }
  return [...new Set(out)].sort();
}

function discoverSuites(root, config = loadConfig()) {
  const files = listFiles(root, config);
  return {
    jest: files.filter((file) => isJestSuite(file, config)),
    playwright: files.filter((file) => isPlaywrightSpec(file, config)),
    e2e: files.filter((file) => isE2eSpec(file, config)),
  };
}

function resolveImport(root, fromFile, spec, config) {
  let base = null;
  if (spec.startsWith(".")) {
    base = path.posix.normalize(
      path.posix.join(path.posix.dirname(fromFile), spec),
    );
  } else {
    for (const [prefix, target] of Object.entries(config.pathAliases || {})) {
      if (!spec.startsWith(prefix)) continue;
      const dir = normalize(target).replace(/\/$/, "");
      base = path.posix.normalize(`${dir}/${spec.slice(prefix.length)}`);
      break;
    }
  }
  if (!base || base === ".." || base.startsWith("../")) return null;
  const exts = config.sourceExtensions || [".ts", ".tsx", ".js", ".json"];
  const candidates = [base];
  for (const ext of exts) candidates.push(base + ext);
  for (const ext of exts) candidates.push(path.posix.join(base, `index${ext}`));
  if (base.endsWith(".js")) {
    const stem = base.slice(0, -3);
    candidates.push(`${stem}.ts`, `${stem}.tsx`);
  }
  for (const candidate of candidates) {
    const clean = normalize(candidate);
    if (clean.startsWith("../")) continue;
    try {
      if (fs.statSync(path.join(root, clean)).isFile()) return clean;
    } catch {
      // not this candidate
    }
  }
  return null;
}

function buildImporters(root, config, files = listFiles(root, config)) {
  const importers = new Map();
  const contents = new Map();
  const errors = [];
  const unresolved = [];
  const exts = config.sourceExtensions || [".ts", ".tsx", ".js", ".json"];
  for (const file of files) {
    if (file.endsWith(".json")) continue;
    if (!exts.some((ext) => file.endsWith(ext))) continue;
    if (/^src\/__tests__\/playwright\/harness\/.*-harness\.js$/.test(file)) {
      continue;
    }
    let text;
    let specs;
    try {
      text = fs.readFileSync(path.join(root, file), "utf8");
      contents.set(file, text);
      specs = ts
        .preProcessFile(text, true, true)
        .importedFiles.map((imp) => imp.fileName);
    } catch {
      errors.push(file);
      continue;
    }
    for (const spec of specs) {
      const internal =
        spec.startsWith(".") ||
        Object.keys(config.pathAliases || {}).some((prefix) =>
          spec.startsWith(prefix),
        );
      if (!internal) continue;
      const target = resolveImport(root, file, spec, config);
      if (!target) {
        if (!ASSET_SPEC.test(spec)) unresolved.push({ file, spec });
        continue;
      }
      if (target === file) continue;
      if (!importers.has(target)) importers.set(target, new Set());
      importers.get(target).add(file);
    }
  }
  return { importers, contents, errors, unresolved };
}

function addReferencesForGroup(group, file, contents, state, targets) {
  const added = new Set();
  for (const suite of targets) {
    const text = contents.get(suite);
    if (text && text.includes(file)) {
      state[group].selected.add(suite);
      added.add(suite);
    }
  }
  return added;
}

function dependents(file, importers, targets) {
  const out = new Set();
  const seen = new Set([file]);
  const queue = [file];
  while (queue.length > 0) {
    const current = queue.shift();
    for (const importer of importers.get(current) || []) {
      if (seen.has(importer)) continue;
      seen.add(importer);
      if (targets.has(importer)) out.add(importer);
      queue.push(importer);
    }
  }
  return out;
}

function snapshotOwner(file) {
  const specSnap = /^(.*\.(?:test|spec)\.tsx?)-snapshots\//.exec(file);
  if (specSnap) return specSnap[1];
  const jestSnap = /^(.*)\/__snapshots__\/(.+)\.snap$/.exec(file);
  if (jestSnap) return path.posix.join(jestSnap[1], jestSnap[2]);
  return null;
}

function testTree(file) {
  return (
    file.startsWith("src/__tests__/") ||
    file.startsWith("harness/tests/") ||
    file.startsWith("e2e/")
  );
}

function underPrefixes(file, prefixes) {
  return (prefixes || []).some((prefix) => {
    const p = normalize(prefix);
    return p.endsWith("/") ? file.startsWith(p) : file === p;
  });
}

function selectAffected({
  root,
  files,
  manifest = loadManifest(),
  config = loadConfig(manifest),
}) {
  const changedFiles = [
    ...new Set((files || []).map(normalize).filter(Boolean)),
  ].sort();
  const discovered = discoverSuites(root, config);
  const { importers, contents, errors, unresolved } = buildImporters(
    root,
    config,
  );
  const discoveredSets = {
    jest: new Set(discovered.jest),
    playwright: new Set(discovered.playwright),
    e2e: new Set(discovered.e2e),
  };
  const alwaysAffectedJest = discovered.jest.filter((suite) =>
    underPrefixes(suite, config.alwaysAffectedJestPaths),
  );
  const state = {
    jest: { selected: new Set(), full: false, fallback: false, reasons: [] },
    playwright: {
      selected: new Set(),
      full: false,
      fallback: false,
      reasons: [],
    },
    e2e: { selected: new Set(), full: false, fallback: false, reasons: [] },
  };
  const full = (group, reason, uncertain) => {
    const entry = state[group];
    entry.full = true;
    if (uncertain) entry.fallback = true;
    if (!entry.reasons.includes(reason)) entry.reasons.push(reason);
  };
  const add = (group, file) => {
    if (discoveredSets[group].has(file)) state[group].selected.add(file);
  };
  const addReverse = (group, file) => {
    const mapped = dependents(file, importers, discoveredSets[group]);
    for (const suite of mapped) state[group].selected.add(suite);
    return mapped;
  };
  const addReferences = (group, file) =>
    addReferencesForGroup(group, file, contents, state, discoveredSets[group]);
  const addGuardrails = () => {
    for (const suite of alwaysAffectedJest) state.jest.selected.add(suite);
  };
  const uncertainJest = (file, mapped, referenced) => {
    if (mapped.size === 0 && referenced.size === 0) {
      full("jest", `no Jest suite imports or references ${file}`, true);
    }
  };

  if (changedFiles.length === 0) {
    for (const group of ["jest", "playwright", "e2e"]) {
      full(group, "no changed files relative to base", true);
    }
  }
  for (const file of errors) {
    for (const group of ["jest", "playwright", "e2e"]) {
      full(group, `could not parse imports in ${file}`, true);
    }
  }
  for (const { file, spec } of unresolved) {
    for (const group of ["jest", "playwright", "e2e"]) {
      full(group, `unresolved internal import ${spec} in ${file}`, true);
    }
  }

  for (const file of changedFiles) {
    if (isJestSuite(file, config)) {
      if (discoveredSets.jest.has(file)) add("jest", file);
      else full("jest", `changed Jest suite is not present: ${file}`, true);
      continue;
    }
    if (isPlaywrightSpec(file, config)) {
      if (discoveredSets.playwright.has(file)) add("playwright", file);
      else
        full(
          "playwright",
          `changed Playwright spec is not present: ${file}`,
          true,
        );
      continue;
    }
    if (isE2eSpec(file, config)) {
      if (discoveredSets.e2e.has(file)) add("e2e", file);
      else full("e2e", `changed E2E spec is not present: ${file}`, true);
      continue;
    }
    const owner = snapshotOwner(file);
    if (owner) {
      if (discoveredSets.playwright.has(owner)) add("playwright", owner);
      else if (discoveredSets.e2e.has(owner)) add("e2e", owner);
      else if (discoveredSets.jest.has(owner)) add("jest", owner);
      else full("jest", `snapshot has no mapped suite: ${file}`, true);
      continue;
    }
    if (testTree(file)) {
      if (file.startsWith("src/__tests__/playwright/")) {
        const mapped = addReverse("playwright", file);
        const referenced = addReferences("playwright", file);
        if (mapped.size === 0 && referenced.size === 0) {
          full(
            "playwright",
            `test asset is not imported by a spec: ${file}`,
            true,
          );
        }
        addReverse("jest", file);
        addReferences("jest", file);
        addReverse("e2e", file);
        addReferences("e2e", file);
      } else if (file.startsWith("src/__tests__/e2e/")) {
        const mapped = addReverse("e2e", file);
        const referenced = addReferences("e2e", file);
        if (mapped.size === 0 && referenced.size === 0) {
          full("e2e", `test asset is not imported by a spec: ${file}`, true);
        }
        addReverse("jest", file);
        addReferences("jest", file);
        addReverse("playwright", file);
        addReferences("playwright", file);
      } else {
        const mapped = addReverse("jest", file);
        const referenced = addReferences("jest", file);
        if (mapped.size === 0 && referenced.size === 0) {
          full("jest", `test helper is not imported by a suite: ${file}`, true);
        }
        addReverse("playwright", file);
        addReferences("playwright", file);
        addReverse("e2e", file);
        addReferences("e2e", file);
      }
      continue;
    }
    if (isDocumentation(file, manifest.documentation)) {
      full(
        "jest",
        `documentation may be read by repository tests: ${file}`,
        true,
      );
      continue;
    }
    if (file.startsWith("src/")) {
      addGuardrails();
      const mappedJest = addReverse("jest", file);
      const referencedJest = addReferences("jest", file);
      uncertainJest(file, mappedJest, referencedJest);
      if (underPrefixes(file, config.broadPlaywrightPaths)) {
        full(
          "playwright",
          `bundled source affects browser harness: ${file}`,
          false,
        );
      } else {
        const mapped = addReverse("playwright", file);
        const referenced = addReferences("playwright", file);
        if (mapped.size === 0 && referenced.size === 0) {
          full("playwright", `no Playwright spec maps to ${file}`, true);
        }
      }
      if (underPrefixes(file, config.broadE2ePaths)) {
        full("e2e", `bundled source affects extension E2E: ${file}`, false);
      } else {
        const mapped = addReverse("e2e", file);
        const referenced = addReferences("e2e", file);
        if (mapped.size === 0 && referenced.size === 0) {
          full("e2e", `no E2E spec maps to ${file}`, true);
        }
      }
      continue;
    }
    if (file.startsWith("harness/")) {
      addGuardrails();
      const mappedJest = addReverse("jest", file);
      const referencedJest = addReferences("jest", file);
      uncertainJest(file, mappedJest, referencedJest);
      addReverse("playwright", file);
      addReferences("playwright", file);
      addReverse("e2e", file);
      addReferences("e2e", file);
      continue;
    }
    if (file.startsWith("scripts/")) {
      addGuardrails();
      const mappedJest = addReverse("jest", file);
      const referencedJest = addReferences("jest", file);
      uncertainJest(file, mappedJest, referencedJest);
      if (underPrefixes(file, config.broadPlaywrightPaths)) {
        full(
          "playwright",
          `build tooling affects browser harness: ${file}`,
          false,
        );
      } else {
        addReverse("playwright", file);
        addReferences("playwright", file);
      }
      if (underPrefixes(file, config.broadE2ePaths)) {
        full("e2e", `build tooling affects extension E2E: ${file}`, false);
      } else {
        addReverse("e2e", file);
        addReferences("e2e", file);
      }
      continue;
    }
    for (const group of ["jest", "playwright", "e2e"]) {
      full(group, `unmapped path: ${file}`, true);
    }
  }

  const finish = (group, outputKey) => {
    const entry = state[group];
    const filesOut = entry.full
      ? [...discoveredSets[group]].sort()
      : [...entry.selected].sort();
    return {
      [outputKey]: filesOut,
      full: entry.full,
      fallback: entry.fallback,
      reasons: [...entry.reasons].sort(),
    };
  };

  const jest = finish("jest", "suites");
  const playwright = finish("playwright", "specs");
  const e2e = finish("e2e", "specs");
  return {
    changedFiles,
    fallback: jest.fallback || playwright.fallback || e2e.fallback,
    jest,
    playwright,
    e2e,
  };
}

module.exports = {
  normalize,
  loadConfig,
  discoverSuites,
  selectAffected,
  isJestSuite,
  isPlaywrightSpec,
  isE2eSpec,
  snapshotOwner,
};
