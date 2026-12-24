"use strict";
/**
 * Mockup frame and menu acceptance (harness/docs/ACCEPTANCE.md).
 *
 * A mockup HTML is never promised without a spec and an itemised checklist.
 * `createArtifacts` extracts every `<section data-screen>` frame, writes:
 *   - `specs/<NNN>-<name>/spec.md` with a Frame requirements section per frame;
 *   - `specs/<NNN>-<name>/acceptance/<name>.frames.json` with the frame inventory;
 *   - `specs/<NNN>-<name>/acceptance/<name>.md` with one row + required-item checklist per frame.
 *
 * A row may be `complete` only when its check passes, every required item is
 * checked, its linked spec is not Draft, its screenshot exists, and its
 * owning production surface files still match the hashes recorded by
 * `verifyChecklist` in `<name>.evidence.json` beside the checklist.
 */

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const cheerio = require("cheerio");
const {
  slugify,
  normalizeRel,
  isNonPathMockup,
  nextSpecDir,
  copyMockupIntoSpec,
} = require("./specs");

const ACCEPTANCE_DIR_NAME = "acceptance";
const ACCEPTANCE_DOC = "harness/docs/ACCEPTANCE.md";
const HEADERS = [
  "Frame / menu",
  "Owning production surface",
  "Concrete change",
  "Test / check",
  "Fresh screenshot",
  "Status",
];
const STATUSES = ["todo", "in-progress", "blocked", "complete"];
const IMAGE_RE = /\.(png|jpe?g|webp)$/i;
const PATH_TOKEN_RE = /(?:src|harness|scripts|specs|docs)\/[A-Za-z0-9_.@/-]+/g;

function normalizeCell(value) {
  let cell = String(value ?? "").trim();
  if (cell.startsWith("`") && cell.endsWith("`") && cell.length >= 2) {
    cell = cell.slice(1, -1).trim();
  }
  return cell.replace(/\\([|\\])/g, "$1");
}

function splitRow(line) {
  let text = line.trim();
  if (!text.startsWith("|")) return null;
  text = text.replace(/^\|/, "").replace(/\|$/, "");
  const cells = [];
  let current = "";
  let escaped = false;
  for (const ch of text) {
    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }
    if (ch === "\\") {
      current += ch;
      escaped = true;
      continue;
    }
    if (ch === "|") {
      cells.push(normalizeCell(current));
      current = "";
      continue;
    }
    current += ch;
  }
  cells.push(normalizeCell(current));
  return cells;
}

function escapeCell(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .replace(/\|/g, "\\|")
    .trim();
}

function collapseText(value) {
  return String(value ?? "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Chrome-ish visible text selectors for extracting mockup requirements. */
const REQUIRED_TEXT_SELECTORS = [
  "h1",
  "h2",
  "h3",
  "h4",
  "button",
  "[role='button']",
  "[role='menuitem']",
  "[role='tab']",
  ".doc-name",
  ".doc-sub",
  ".title-tag",
  ".rgroup-label",
  ".cmd-search",
  ".meta-chip",
  ".paper-meta",
  ".doc-meta",
  ".pres-chip",
  ".pd-counter",
  ".pd-select",
  ".pd-exit",
  ".ps-label",
  ".ps-series",
  ".sb-item",
  ".ctx-label",
  ".props-label",
  ".toc-item",
  ".rnum",
  ".rbtn",
  ".rbtn.wide",
  ".rbtn.field",
  ".rbtn.secondary",
  ".rbtn.primary",
].join(", ");

/** Every frame object extracted from a mockup HTML document. */
function extractMockupManifest(html) {
  const $ = cheerio.load(String(html ?? ""));
  const frames = [];
  const seen = new Set();
  $("section[data-screen]").each((_, el) => {
    const section = $(el);
    const id = collapseText(section.attr("data-screen") || "");
    if (!id) return;
    const label = collapseText(section.attr("aria-label") || "");
    const item = label ? `${id} — ${label}` : id;
    if (seen.has(item)) return;
    seen.add(item);
    const required = [];
    const add = (raw) => {
      const text = collapseText(raw);
      if (!text || text.length < 2 || text.length > 160) return;
      if (!/[A-Za-z0-9]/.test(text)) return;
      if (required.includes(text)) return;
      required.push(text);
    };
    section.find(REQUIRED_TEXT_SELECTORS).each((__, node) => {
      add($(node).text());
    });
    section.find("[title], [aria-label], [placeholder]").each((__, node) => {
      const tag = $(node);
      add(tag.attr("title"));
      add(tag.attr("aria-label"));
      add(tag.attr("placeholder"));
    });
    frames.push({ id, label, item, required: required.slice(0, 60) });
  });
  return frames;
}

/** Frame row names only; kept for callers that just need inventory. */
function extractMockupFrames(html) {
  return extractMockupManifest(html).map((frame) => frame.item);
}

function parseRequiredSections(lines) {
  const sections = [];
  let inRequired = false;
  let current = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const h2 = /^##\s+(.+)$/.exec(line);
    if (h2) {
      inRequired = h2[1].trim().toLowerCase() === "required items";
      current = null;
      continue;
    }
    if (!inRequired) continue;
    const h3 = /^###\s+(.+)$/.exec(line);
    if (h3) {
      current = {
        item: normalizeCell(h3[1].replace(/\s+#+$/, "")),
        line: i + 1,
        items: [],
      };
      sections.push(current);
      continue;
    }
    if (!current) continue;
    const check = /^\s*[-*]\s+\[([ xX])\]\s+(.+)$/.exec(lines[i]);
    if (check) {
      current.items.push({
        checked: check[1].toLowerCase() === "x",
        text: collapseText(check[2]),
        line: i + 1,
      });
    }
  }
  return sections;
}

function parseChecklist(text) {
  const lines = text.split(/\r?\n/);
  const expected = HEADERS.map((h) => h.toLowerCase());
  let headerIndex = -1;
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].trim().startsWith("|")) continue;
    const cells = splitRow(lines[i]);
    if (
      cells &&
      cells.length === expected.length &&
      cells.every((cell, index) => cell.toLowerCase() === expected[index])
    ) {
      headerIndex = i;
      break;
    }
  }
  if (headerIndex < 0) {
    return {
      metadata: {},
      rows: [],
      requiredSections: [],
      problems: [
        `missing required table header | ${HEADERS.join(" | ")} | (see ${ACCEPTANCE_DOC})`,
      ],
    };
  }

  const metadata = {};
  for (const line of lines.slice(0, headerIndex)) {
    const m = /^([A-Za-z][A-Za-z0-9 /_-]*):\s*(.*)$/.exec(line.trim());
    if (m) metadata[m[1].trim().toLowerCase()] = normalizeCell(m[2]);
  }

  const rows = [];
  const problems = [];
  for (let i = headerIndex + 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim().startsWith("|")) break;
    const cells = splitRow(line);
    if (!cells) continue;
    if (cells.every((cell) => /^:?-+:?$/.test(cell))) continue;
    if (cells.length !== HEADERS.length) {
      problems.push(
        `row ${i + 1}: expected ${HEADERS.length} columns, found ${cells.length}`,
      );
      continue;
    }
    rows.push({
      line: i + 1,
      item: cells[0],
      surface: cells[1],
      change: cells[2],
      check: cells[3],
      screenshot: cells[4],
      status: cells[5],
    });
  }
  const requiredSections = parseRequiredSections(lines);
  const byItem = new Map(requiredSections.map((sec) => [sec.item, sec]));
  for (const row of rows) row.required = byItem.get(row.item) ?? null;
  return { metadata, rows, requiredSections, problems };
}

function specScaffold({ name, specDir, specName, fileSlug, mockup, today, frames }) {
  const frameSections = frames.map((frame) => {
    const bullets =
      frame.required.length > 0
        ? frame.required.map((item) => `- ${item}`).join("\n")
        : "- Add the concrete required elements for this frame or menu.";
    return [
      `### ${frame.item}`,
      "",
      `Mockup frame: \`${frame.id}\``,
      "",
      "Required elements from the mockup:",
      "",
      bullets,
      "",
      "Production mapping and design decisions: (fill in before implementation).",
      "",
    ].join("\n");
  });
  return [
    `# Feature Specification: ${name}`,
    "",
    `**Mockup**: \`${mockup}\``,
    `**Spec**: \`${specName}\``,
    `**Created**: ${today}`,
    "**Status**: Draft",
    "**Workflow**: mockup-frames",
    "",
    "## Sections",
    "",
    "- Problem",
    "- Frame requirements",
    "- Decisions",
    "- Behaviour",
    "- Design",
    "- Out of scope",
    "- Testing",
    "- Files",
    "",
    "## Problem",
    "",
    "Describe the gap between the product and the mockup. Every promised frame or menu is in scope unless this spec lists it under Out of scope.",
    "",
    "## Frame requirements",
    "",
    frameSections.join("\n"),
    "## Decisions",
    "",
    "- Fill in the implementation decisions that resolve how the mockup maps onto existing Flow surfaces.",
    "",
    "## Behaviour",
    "",
    "| Trigger | Result |",
    "| --- | --- |",
    "| Fill in each frame's interaction and state. | |",
    "",
    "## Design",
    "",
    "Reuse shared Flow tokens, components and panel chrome; record any new shared piece here.",
    "",
    "## Out of scope",
    "",
    "- List anything the mockup shows that this spec deliberately does not ship.",
    "",
    "## Testing",
    "",
    "- Playwright webview/panel tests for each changed production surface.",
    `- Fresh rendered screenshots under \`${specDir}/${ACCEPTANCE_DIR_NAME}/${fileSlug}/\` with \`npm run acceptance:verify -- ${specDir}/${ACCEPTANCE_DIR_NAME}/${fileSlug}.md\`.`,
    "- `npm run gate`.",
    "",
    "## Files",
    "",
    "| File | Role |",
    "| --- | --- |",
    "| Fill in only files actually modified. | |",
    "",
  ].join("\n");
}

function checklistScaffold({
  name,
  specRel,
  mockup,
  manifestRel,
  today,
  frames,
}) {
  const lines = [
    `# Frame acceptance — ${name}`,
    "",
    `Spec: ${specRel}`,
    `Mockup: ${mockup}`,
    `Manifest: ${manifestRel}`,
    `Created: ${today}`,
    "",
    `| ${HEADERS.join(" | ")} |`,
    `| ${HEADERS.map(() => "---").join(" | ")} |`,
    ...frames.map((frame) => `| ${escapeCell(frame.item)} | | | | | todo |`),
    "",
    "## Required items",
    "",
  ];
  for (const frame of frames) {
    lines.push(`### ${frame.item}`, "");
    const seeds =
      frame.required.length > 0
        ? frame.required
        : ["Add concrete required items for this frame or menu."];
    for (const item of seeds) lines.push(`- [ ] ${item}`);
    lines.push("");
  }
  return lines.join("\n");
}

function createArtifacts(root, opts) {
  const name = String(opts.name ?? "").trim();
  if (!name) throw new Error("mockup:new needs a feature name");
  const slug = slugify(name);
  const existingChecklist = acceptanceDirs(root)
    .map((dir) => `${dir}/${slug}.md`)
    .find((rel) => fs.existsSync(path.join(root, rel)));
  if (existingChecklist) {
    throw new Error(`${existingChecklist} already exists; edit it instead of overwriting`);
  }
  const mockupOpt = opts.mockup ?? opts.html;
  let mockupSourceRel = null;
  let frames;
  if (mockupOpt) {
    const abs = path.resolve(root, mockupOpt);
    if (!fs.existsSync(abs)) throw new Error(`mockup not found: ${mockupOpt}`);
    if (!fs.statSync(abs).isFile()) throw new Error(`mockup must be a file: ${mockupOpt}`);
    mockupSourceRel = normalizeRel(root, abs);
    frames = extractMockupManifest(fs.readFileSync(abs, "utf8"));
    if (frames.length === 0) {
      throw new Error(
        `no <section data-screen="…"> frames found in ${mockupSourceRel}; pass --frames "first, second"`,
      );
    }
  } else if (Array.isArray(opts.frames) && opts.frames.length > 0) {
    frames = opts.frames
      .map((f) => String(f).trim())
      .filter(Boolean)
      .map((item) => ({ id: slugify(item), label: "", item, required: [] }));
  } else {
    throw new Error(
      'mockup:new needs --html <path> or --frames "first, second"',
    );
  }

  const specDir = opts.spec
    ? normalizeRel(root, opts.spec).replace(/\/spec\.md$/i, "")
    : nextSpecDir(root, slug);
  if (!/^specs\/\d{3}-[a-z0-9-]+$/.test(specDir)) {
    throw new Error(`spec folder must be specs/<NNN>-<name>: ${specDir}`);
  }
  const specRel = path.posix.join(specDir, "spec.md");
  const acceptanceDir = path.posix.join(specDir, ACCEPTANCE_DIR_NAME);
  const checklistRel = `${acceptanceDir}/${slug}.md`;
  const manifestRel = `${acceptanceDir}/${slug}.frames.json`;
  for (const rel of [specRel, checklistRel, manifestRel]) {
    if (fs.existsSync(path.join(root, rel))) {
      throw new Error(`${rel} already exists; edit it instead of overwriting`);
    }
  }
  let mockupRel = "(manual)";
  if (mockupSourceRel) {
    if (mockupSourceRel.startsWith(`${specDir}/`)) {
      mockupRel = mockupSourceRel;
    } else {
      const baseName = path.posix.basename(mockupSourceRel);
      mockupRel = path.posix.join(
        specDir,
        /\.html?$/i.test(baseName) ? baseName : "mockup.html",
      );
      if (fs.existsSync(path.join(root, mockupRel))) {
        throw new Error(`${mockupRel} already exists`);
      }
    }
  }
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const mockupSha256 = mockupSourceRel
    ? sha256File(path.resolve(root, mockupSourceRel))
    : "";
  const manifest = {
    version: 1,
    name,
    mockup: mockupRel,
    mockupSha256,
    created: today,
    frames,
  };
  const specText = specScaffold({
    name,
    specDir,
    specName: path.posix.basename(specDir),
    fileSlug: slug,
    mockup: mockupRel,
    today,
    frames,
  });
  const checklistText = checklistScaffold({
    name,
    specRel,
    mockup: mockupRel,
    manifestRel,
    today,
    frames,
  });
  for (const rel of [specRel, checklistRel, manifestRel]) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  }
  if (mockupSourceRel && mockupSourceRel !== mockupRel) {
    copyMockupIntoSpec(root, mockupSourceRel, specDir);
  }
  fs.writeFileSync(path.join(root, specRel), specText);
  fs.writeFileSync(
    path.join(root, manifestRel),
    JSON.stringify(manifest, null, 2) + "\n",
  );
  fs.writeFileSync(path.join(root, checklistRel), checklistText);
  return {
    spec: specRel,
    checklist: checklistRel,
    manifest: manifestRel,
    rel: checklistRel,
    abs: path.join(root, checklistRel),
    frames: frames.map((f) => f.item),
  };
}

function evidenceRelFor(checklistRel) {
  return checklistRel.replace(/\.md$/i, ".evidence.json");
}

function checkCommandProblem(command, root) {
  const cmd = String(command ?? "").trim();
  if (!cmd) return "is empty";
  if (/[\r\n]/.test(cmd)) return "must be a single line";
  if (/[|&;<>`$()]/.test(cmd)) {
    return "must be one focused command without shell metacharacters";
  }
  const tokens = cmd.split(/\s+/);
  let idx = 0;
  while (idx < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[idx])) {
    idx++;
  }
  const prog = tokens[idx];
  if (!prog) return "has no command";
  let scripts = {};
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(root, "package.json"), "utf8"),
    );
    scripts = pkg.scripts ?? {};
  } catch {
    scripts = {};
  }
  const missingPaths = (args) => {
    const paths = args
      .map((a) => a.replace(/^['"]|['"]$/g, ""))
      .filter(
        (t) =>
          !t.startsWith("-") &&
          (t.includes("/") || /\.(ts|tsx|js|jsx)$/.test(t)),
      );
    return paths.filter((p) => !fs.existsSync(path.resolve(root, p)));
  };
  if (prog === "npm") {
    if (tokens[idx + 1] === "run" || tokens[idx + 1] === "run-script") {
      const script = tokens[idx + 2];
      if (!script) return "needs an npm script name";
      if (!scripts[script])
        return `npm script "${script}" is not in package.json`;
      return null;
    }
    if (tokens[idx + 1] === "test") {
      if (!scripts.test) return 'package.json has no "test" script';
      return null;
    }
    return "must run an npm script (npm run <script>) or npm test";
  }
  if (prog === "npx") {
    const tool = tokens[idx + 1];
    if (tool === "jest") {
      const missing = missingPaths(tokens.slice(idx + 2));
      return missing.length
        ? `test path not found: ${missing.join(", ")}`
        : null;
    }
    if (tool === "playwright") {
      if (tokens[idx + 2] !== "test") return 'use "npx playwright test …"';
      const missing = missingPaths(tokens.slice(idx + 3));
      return missing.length
        ? `playwright path not found: ${missing.join(", ")}`
        : null;
    }
    return "must use npx jest or npx playwright test";
  }
  if (prog === "node") {
    const target = tokens[idx + 1];
    if (!target) return "needs a script path";
    const clean = target.replace(/^['"]|['"]$/g, "");
    if (!fs.existsSync(path.resolve(root, clean))) {
      return `script not found: ${target}`;
    }
    return null;
  }
  return `must start with npm, npx or node (got "${prog}")`;
}

function screenshotProblem(relPath, root) {
  const value = String(relPath ?? "").trim();
  if (!value) return "is empty";
  if (/^[a-z]+:\/\//i.test(value) || path.isAbsolute(value)) {
    return "must be a repo-relative path";
  }
  const normalized = value.replace(/\\/g, "/").replace(/^(?:\.\/)+/, "");
  const segments = normalized.split("/");
  if (segments.includes("..")) {
    return "must stay inside the repo";
  }
  if (
    segments.some((seg) => /^(?:tmp|test-output|dist|out|node_modules)$/i.test(seg))
  ) {
    return "must be a committed path (not tmp/, test-output/, dist/ or out/)";
  }
  if (!IMAGE_RE.test(normalized)) {
    return "must be a PNG, JPG or WebP image";
  }
  const abs = path.join(root, normalized);
  let stat;
  try {
    stat = fs.statSync(abs);
  } catch {
    return `file does not exist: ${normalized}`;
  }
  if (!stat.isFile()) return `not a file: ${normalized}`;
  if (stat.size === 0) return `is empty: ${normalized}`;
  return null;
}

function sha256File(abs) {
  return crypto.createHash("sha256").update(fs.readFileSync(abs)).digest("hex");
}

/**
 * Production-surface hash: text files are hashed with LF line endings so a
 * worktree (LF) and the main checkout (CRLF, core.autocrlf) agree.
 */
function sha256SurfaceFile(abs) {
  const raw = fs.readFileSync(abs);
  if (raw.includes(0)) return crypto.createHash("sha256").update(raw).digest("hex");
  const text = raw.toString("utf8").replace(/\r\n/g, "\n");
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

function surfacePaths(surface) {
  const text = String(surface ?? "");
  const matches = text.match(PATH_TOKEN_RE) || [];
  const cleaned = matches
    .map((p) => p.replace(/[.,;:)]+$/g, ""))
    .filter(Boolean);
  return [...new Set(cleaned)];
}

function surfaceProblem(surface, root) {
  const paths = surfacePaths(surface);
  if (paths.length === 0) {
    return "must name at least one existing repo path (for example `src/webview/features/presentation.ts`)";
  }
  const outside = paths.filter((p) => path.isAbsolute(p) || p.split("/").includes(".."));
  if (outside.length > 0) return `must stay inside the repo: ${outside.join(", ")}`;
  const missing = paths.filter((p) => !fs.existsSync(path.join(root, p)));
  if (missing.length > 0) return `path not found: ${missing.join(", ")}`;
  return null;
}

function hashDir(root, relDir) {
  const out = [];
  const walk = (absDir) => {
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      const abs = path.join(absDir, entry.name);
      if (entry.isDirectory()) walk(abs);
      else if (entry.isFile()) {
        const rel = path
          .relative(path.join(root, relDir), abs)
          .split(path.sep)
          .join("/");
        out.push([rel, sha256SurfaceFile(abs)]);
      }
    }
  };
  walk(path.join(root, relDir));
  out.sort((a, b) => a[0].localeCompare(b[0]));
  return out;
}

/** Stable hash map of the files behind an Owning production surface cell. */
function surfaceHashes(root, surface) {
  const result = {};
  for (const rel of surfacePaths(surface)) {
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) continue;
    const stat = fs.statSync(abs);
    if (stat.isDirectory()) {
      for (const [inner, hash] of hashDir(root, rel)) {
        result[`${rel}/${inner}`] = hash;
      }
    } else if (stat.isFile()) {
      result[rel] = sha256SurfaceFile(abs);
    }
  }
  return result;
}

function readEvidence(root, checklistRel) {
  const rel = evidenceRelFor(checklistRel);
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) {
    return {
      rel,
      value: null,
      problem: `missing evidence ${rel}; run npm run acceptance:verify -- ${checklistRel}`,
    };
  }
  try {
    const value = JSON.parse(fs.readFileSync(abs, "utf8"));
    if (!value || typeof value !== "object" || !value.items) {
      return {
        rel,
        value: null,
        problem: `${rel} is not a valid evidence file`,
      };
    }
    return { rel, value, problem: null };
  } catch (err) {
    return {
      rel,
      value: null,
      problem: `${rel} could not be read: ${err.message}`,
    };
  }
}

function metadataPathProblem(value, label) {
  if (!value || !value.trim()) return `${label} metadata is missing`;
  const normalized = value.trim().replace(/\\/g, "/");
  if (path.isAbsolute(normalized) || normalized.split("/").includes("..")) {
    return `${label} metadata must be a repo-relative path`;
  }
  return null;
}

function specStatusProblem(specText, root, specRel) {
  const m = /^\*\*Status(?:\*\*:|:\*\*)\s*(.+)$/m.exec(specText);
  if (!m) return `${specRel} has no **Status**: line`;
  const status = m[1].trim();
  if (
    ![
      "Draft",
      "In progress",
      "In validation",
      "Implemented",
      "Superseded",
    ].some((s) => status.startsWith(s))
  ) {
    return `${specRel} has an invalid **Status**: line`;
  }
  return null;
}

function validateManifestAndSpec(
  root,
  checklistRel,
  parsed,
  rows,
  problems,
  statuses,
) {
  const metadata = parsed.metadata;
  const manifestRel = metadata.manifest;
  const specRel = metadata.spec;
  const mProblem = metadataPathProblem(manifestRel, "Manifest");
  if (mProblem) problems.push(`${checklistRel}: ${mProblem}`);
  const sProblem = metadataPathProblem(specRel, "Spec");
  if (sProblem) problems.push(`${checklistRel}: ${sProblem}`);
  if (mProblem || sProblem) return;

  const manifestAbs = path.join(root, manifestRel);
  const specAbs = path.join(root, specRel);
  let manifest = null;
  if (!fs.existsSync(manifestAbs)) {
    problems.push(
      `${checklistRel}: manifest file does not exist: ${manifestRel}`,
    );
  } else {
    try {
      manifest = JSON.parse(fs.readFileSync(manifestAbs, "utf8"));
    } catch (err) {
      problems.push(
        `${checklistRel}: manifest ${manifestRel} is not valid JSON: ${err.message}`,
      );
    }
  }
  let specText = "";
  if (!fs.existsSync(specAbs)) {
    problems.push(`${checklistRel}: spec file does not exist: ${specRel}`);
  } else {
    specText = fs.readFileSync(specAbs, "utf8");
    const st = specStatusProblem(specText, root, specRel);
    if (st) problems.push(`${checklistRel}: ${st}`);
    if (
      statuses.has("complete") &&
      /^\*\*Status(?:\*\*:|:\*\*)\s*Draft\b/m.test(specText)
    ) {
      problems.push(
        `${checklistRel}: spec ${specRel} is still Draft; update it before marking rows complete`,
      );
    }
    if (metadata.mockup && !isNonPathMockup(metadata.mockup)) {
      const mockupRel = path.posix.normalize(
        metadata.mockup.trim().replace(/\\/g, "/"),
      );
      if (!mockupRel.startsWith("specs/")) {
        problems.push(
          `${checklistRel}: Mockup metadata must point under specs/ or be (manual)/(not retained)`,
        );
      } else {
        let isFile = false;
        try {
          isFile = fs.statSync(path.join(root, mockupRel)).isFile();
        } catch {
          isFile = false;
        }
        if (!isFile) problems.push(`${checklistRel}: mockup file does not exist or is not a file: ${mockupRel}`);
      }
      if (!specText.includes(metadata.mockup)) {
        problems.push(
          `${checklistRel}: spec ${specRel} does not name mockup ${metadata.mockup}`,
        );
      }
    }
    if (
      manifest &&
      manifest.mockup &&
      metadata.mockup &&
      manifest.mockup !== metadata.mockup
    ) {
      problems.push(
        `${checklistRel}: manifest mockup ${manifest.mockup} does not match Mockup metadata ${metadata.mockup}`,
      );
    }
    if (!/^##\s+Frame requirements\s*$/m.test(specText)) {
      problems.push(
        `${checklistRel}: spec ${specRel} has no "## Frame requirements" section`,
      );
    }
  }

  const manifestFrames = Array.isArray(manifest?.frames) ? manifest.frames : [];
  if (manifest && manifestFrames.length === 0) {
    problems.push(`${checklistRel}: manifest ${manifestRel} has no frames`);
  } else {
    const invalid = manifestFrames.filter(
      (f) => !f || typeof f !== "object" || typeof f.item !== "string" || !f.item.trim(),
    );
    if (invalid.length > 0) {
      problems.push(`${checklistRel}: manifest ${manifestRel} has ${invalid.length} invalid frame entr${invalid.length === 1 ? "y" : "ies"}`);
    }
  }
  const manifestItems = manifestFrames
    .map((f) => (f && typeof f === "object" ? f.item : null))
    .filter((item) => typeof item === "string" && item.length > 0);
  const rowItems = rows.map((r) => r.item);
  const missingRows = manifestItems.filter((item) => !rowItems.includes(item));
  const extraRows = rowItems.filter((item) => !manifestItems.includes(item));
  if (missingRows.length > 0) {
    problems.push(
      `${checklistRel}: missing checklist row(s) for mockup frame(s): ${missingRows.join(", ")}`,
    );
  }
  if (extraRows.length > 0) {
    problems.push(
      `${checklistRel}: checklist row(s) not in the mockup manifest: ${extraRows.join(", ")}`,
    );
  }
  if (specText) {
    const lines = specText.split(/\r?\n/);
    let inFrameReq = false;
    const specSections = new Map();
    let current = null;
    for (const line of lines) {
      if (/^##\s+/.test(line)) {
        inFrameReq = /^##\s+Frame requirements\s*$/i.test(line);
        current = null;
        continue;
      }
      if (!inFrameReq) continue;
      const h3 = /^###\s+(.+)$/.exec(line);
      if (h3) {
        current = h3[1].trim();
        specSections.set(current, []);
        continue;
      }
      if (current && line.trim()) specSections.get(current).push(line.trim());
    }
    for (const item of rowItems) {
      if (!specSections.has(item)) {
        problems.push(
          `${checklistRel}: spec ${specRel} has no "### ${item}" requirement section`,
        );
      } else {
        const body = specSections.get(item);
        if (!body.some((line) => /^[-*]\s+\S/.test(line))) {
          problems.push(
            `${checklistRel}: spec ${specRel} section "${item}" has no required items`,
          );
        }
      }
    }
  }
}

function validateChecklist(root, checklistRel, text, opts = {}) {
  const requireEvidence = opts.requireEvidence !== false;
  const parsed = parseChecklist(text);
  const problems = [...parsed.problems];
  const seenItems = new Set();
  let complete = 0;
  let evidence = null;
  const ensureEvidence = () => {
    if (!evidence) evidence = readEvidence(root, checklistRel);
    return evidence;
  };
  const parsedStatuses = new Set(
    parsed.rows.map((r) => r.status.trim().toLowerCase()).filter(Boolean),
  );

  const requiredSeen = new Set();
  for (const sec of parsed.requiredSections) {
    if (requiredSeen.has(sec.item)) {
      problems.push(
        `${checklistRel}:${sec.line}: duplicate Required items section "${sec.item}"`,
      );
    }
    requiredSeen.add(sec.item);
    if (sec.items.length === 0) {
      problems.push(
        `${checklistRel}:${sec.line}: Required items section "${sec.item}" has no checklist items`,
      );
    }
  }

  parsed.rows.forEach((row, index) => {
    const label = row.item || `row ${index + 1}`;
    const where = `${checklistRel}:${row.line} (${label})`;
    if (!row.item) problems.push(`${where}: frame / menu is empty`);
    if (row.item && seenItems.has(row.item)) {
      problems.push(`${where}: duplicate frame / menu "${row.item}"`);
    }
    if (row.item) seenItems.add(row.item);

    if (!row.required) {
      problems.push(
        `${where}: missing "### ${row.item}" Required items section`,
      );
    } else if (row.required.items.length === 0) {
      problems.push(`${where}: Required items section has no - [ ] items`);
    }

    const status = row.status.trim().toLowerCase();
    if (!STATUSES.includes(status)) {
      problems.push(
        `${where}: status "${row.status}" must be one of ${STATUSES.join(", ")}`,
      );
      return;
    }
    if (status !== "complete") return;
    complete++;

    for (const [field, value] of [
      ["owning production surface", row.surface],
      ["concrete change", row.change],
      ["test / check", row.check],
      ["fresh screenshot", row.screenshot],
    ]) {
      if (!value.trim()) problems.push(`${where}: ${field} is empty`);
    }
    if (row.surface.trim()) {
      const msg = surfaceProblem(row.surface, root);
      if (msg) problems.push(`${where}: owning production surface ${msg}`);
    }
    if (row.required && row.required.items.length > 0) {
      const unchecked = row.required.items.filter((i) => !i.checked);
      if (unchecked.length > 0) {
        problems.push(
          `${where}: ${unchecked.length} required item(s) still unchecked (first: "${unchecked[0].text}")`,
        );
      }
    }
    if (row.check.trim()) {
      const msg = checkCommandProblem(row.check, root);
      if (msg) problems.push(`${where}: test / check ${msg}`);
    }
    if (row.screenshot.trim()) {
      const msg = screenshotProblem(row.screenshot, root);
      if (msg) problems.push(`${where}: fresh screenshot ${msg}`);
    }
    if (!requireEvidence) return;

    const ev = ensureEvidence();
    if (ev.problem) {
      problems.push(`${where}: ${ev.problem}`);
      return;
    }
    const entry = ev.value.items[row.item];
    if (!entry) {
      problems.push(
        `${where}: no verified evidence for this row; run npm run acceptance:verify -- ${checklistRel}`,
      );
      return;
    }
    if (entry.check !== row.check.trim()) {
      problems.push(
        `${where}: evidence check does not match the row; re-run acceptance:verify`,
      );
    }
    if (entry.screenshot !== row.screenshot.trim()) {
      problems.push(
        `${where}: evidence screenshot does not match the row; re-run acceptance:verify`,
      );
    }
    if (entry.change !== row.change.trim()) {
      problems.push(
        `${where}: evidence concrete change does not match the row; re-run acceptance:verify`,
      );
    }
    if (entry.surface !== row.surface.trim()) {
      problems.push(
        `${where}: evidence surface does not match the row; re-run acceptance:verify`,
      );
    }
    if (entry.exitCode !== 0) {
      problems.push(`${where}: evidence shows a failing check`);
    }
    if (!ev.value.verifiedAt || Number.isNaN(Date.parse(ev.value.verifiedAt))) {
      problems.push(`${where}: evidence has no valid verifiedAt timestamp`);
    }
    if (!entry.sha256) {
      problems.push(
        `${where}: evidence has no screenshot hash; re-run acceptance:verify`,
      );
    } else if (row.screenshot.trim()) {
      const abs = path.join(root, row.screenshot.trim());
      if (imgExists(abs) && entry.sha256 !== sha256File(abs)) {
        problems.push(
          `${where}: screenshot changed since verification; re-run acceptance:verify`,
        );
      }
    }
    const recordedRequired = Array.isArray(entry.required)
      ? entry.required
      : [];
    const rowRequired = row.required
      ? row.required.items.map((i) => i.text)
      : [];
    if (JSON.stringify(recordedRequired) !== JSON.stringify(rowRequired)) {
      problems.push(
        `${where}: required items changed since verification; re-run acceptance:verify`,
      );
    }
    const expectedHashes = surfaceHashes(root, row.surface);
    const recordedHashes =
      entry.surfaceHashes && typeof entry.surfaceHashes === "object"
        ? entry.surfaceHashes
        : null;
    if (!recordedHashes) {
      problems.push(
        `${where}: evidence has no production-surface hashes; re-run acceptance:verify`,
      );
    } else {
      for (const [rel, hash] of Object.entries(expectedHashes)) {
        if (!recordedHashes[rel]) {
          problems.push(
            `${where}: production surface ${rel} is new since verification; re-run acceptance:verify`,
          );
        } else if (recordedHashes[rel] !== hash) {
          problems.push(
            `${where}: production surface ${rel} changed since verification; re-run acceptance:verify`,
          );
        }
      }
      for (const rel of Object.keys(recordedHashes)) {
        if (!expectedHashes[rel]) {
          problems.push(
            `${where}: production surface ${rel} is no longer referenced; re-run acceptance:verify`,
          );
        }
      }
    }
  });

  validateManifestAndSpec(
    root,
    checklistRel,
    parsed,
    parsed.rows,
    problems,
    parsedStatuses,
  );

  return {
    problems,
    rows: parsed.rows,
    metadata: parsed.metadata,
    complete,
  };
}

function imgExists(abs) {
  try {
    return fs.statSync(abs).isFile();
  } catch {
    return false;
  }
}

/** Acceptance folders of every numbered spec that has one. */
function acceptanceDirs(root) {
  const specsDir = path.join(root, "specs");
  if (!fs.existsSync(specsDir)) return [];
  return fs
    .readdirSync(specsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d{3}-/.test(entry.name))
    .map((entry) => `specs/${entry.name}/${ACCEPTANCE_DIR_NAME}`)
    .filter((rel) => fs.existsSync(path.join(root, rel)))
    .sort();
}

function lintAcceptance(root, files) {
  const dirs = acceptanceDirs(root);
  let rels;
  if (files && files.length > 0) {
    rels = files.map((file) => normalizeRel(root, file));
  } else {
    rels = [];
    for (const dir of dirs) {
      for (const name of fs.readdirSync(path.join(root, dir))) {
        if (
          name.endsWith(".md") &&
          name.toLowerCase() !== "readme.md" &&
          !name.startsWith(".")
        ) {
          rels.push(`${dir}/${name}`);
        }
      }
    }
    rels.sort();
  }
  const problems = [];
  let checked = 0;
  let complete = 0;
  for (const rel of rels) {
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) {
      problems.push(`${rel}: file not found`);
      continue;
    }
    checked++;
    const result = validateChecklist(root, rel, fs.readFileSync(abs, "utf8"));
    complete += result.complete;
    problems.push(...result.problems);
  }
  if (!files || files.length === 0) {
    for (const dir of dirs) {
      for (const name of fs.readdirSync(path.join(root, dir)).sort()) {
        if (!name.endsWith(".frames.json")) continue;
        const checklist = `${dir}/${name.replace(/\.frames\.json$/, ".md")}`;
        if (!fs.existsSync(path.join(root, checklist))) {
          problems.push(
            `${dir}/${name}: frame manifest has no matching checklist ${checklist}`,
          );
        }
      }
    }
  }
  return { checked, complete, problems };
}

function verifyChecklist(root, file, opts = {}) {
  const rel = normalizeRel(root, file);
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) {
    return { ok: false, problems: [`${rel}: file not found`], verified: 0 };
  }
  const text = fs.readFileSync(abs, "utf8");
  const pre = validateChecklist(root, rel, text, { requireEvidence: false });
  if (pre.problems.length > 0) {
    return { ok: false, problems: pre.problems, verified: 0 };
  }
  const completeRows = pre.rows.filter(
    (row) => row.status.trim().toLowerCase() === "complete",
  );
  if (completeRows.length === 0) {
    return {
      ok: true,
      verified: 0,
      evidencePath: null,
      problems: [],
    };
  }
  const commands = [...new Set(completeRows.map((row) => row.check.trim()))];
  const runner =
    opts.run ??
    ((command) =>
      spawnSync(command, {
        cwd: root,
        shell: true,
        stdio: "inherit",
      }).status ?? 1);
  const failed = [];
  for (const command of commands) {
    if (opts.onCommand) opts.onCommand(command);
    let status;
    try {
      status = runner(command);
    } catch {
      status = 1;
    }
    if (status !== 0) failed.push(`${command} exited with ${status}`);
  }
  if (failed.length > 0) {
    return { ok: false, problems: failed, verified: 0 };
  }
  const items = {};
  for (const row of completeRows) {
    const screenshot = row.screenshot.trim();
    items[row.item] = {
      check: row.check.trim(),
      screenshot,
      sha256: sha256File(path.join(root, screenshot)),
      change: row.change.trim(),
      surface: row.surface.trim(),
      surfaceHashes: surfaceHashes(root, row.surface),
      required: row.required ? row.required.items.map((i) => i.text) : [],
      exitCode: 0,
    };
  }
  const evidence = {
    version: 2,
    checklist: rel,
    spec: pre.metadata.spec,
    verifiedAt: new Date().toISOString(),
    items,
  };
  const evRel = evidenceRelFor(rel);
  const evAbs = path.join(root, evRel);
  fs.mkdirSync(path.dirname(evAbs), { recursive: true });
  fs.writeFileSync(evAbs, JSON.stringify(evidence, null, 2) + "\n");
  return {
    ok: true,
    verified: completeRows.length,
    evidencePath: evRel,
    problems: [],
  };
}

module.exports = {
  ACCEPTANCE_DIR_NAME,
  ACCEPTANCE_DOC,
  acceptanceDirs,
  HEADERS,
  STATUSES,
  slugify,
  extractMockupManifest,
  extractMockupFrames,
  parseChecklist,
  parseRequiredSections,
  createArtifacts,
  evidenceRelFor,
  checkCommandProblem,
  screenshotProblem,
  surfacePaths,
  surfaceProblem,
  surfaceHashes,
  sha256File,
  validateChecklist,
  lintAcceptance,
  verifyChecklist,
};
