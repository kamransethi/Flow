"use strict";
/**
 * harness/lib/docsDelta.js — what changed since the last docs refresh, for the
 * flow-docs skill's Phase 0 and 1. Pure helpers; the git and file reads are in
 * harness/bin/docs-delta.js.
 */

const SETTING_PREFIX = "flow.";
const MARKER = /Last docs refresh: `([0-9a-f]{7,40})`/;

/** The commit the docs reflect, from the shot manifest's marker line. */
function readRefreshMarker(manifestText) {
  const m = MARKER.exec(manifestText);
  return m ? m[1] : null;
}

/** Rewrites the manifest's marker line to point at `sha` on `date`. */
function writeRefreshMarker(manifestText, sha, date) {
  return manifestText.replace(
    /Last docs refresh: `[0-9a-f]{7,40}` \(\d{4}-\d{2}-\d{2}\)/,
    `Last docs refresh: \`${sha}\` (${date})`,
  );
}

const nls = (value, strings) =>
  typeof value === "string" && /^%.+%$/.test(value)
    ? (strings[value.slice(1, -1)] ?? value)
    : value;

/** User-facing names a package.json contributes: commands, LM tools, settings. */
function contributedNames(pkg, strings = {}) {
  const c = pkg.contributes ?? {};
  const config = Array.isArray(c.configuration)
    ? c.configuration
    : [c.configuration ?? {}];
  return {
    commands: Object.fromEntries(
      (c.commands ?? []).map((cmd) => [cmd.command, nls(cmd.title, strings)]),
    ),
    tools: Object.fromEntries(
      (c.languageModelTools ?? []).map((t) => [t.name, t.name]),
    ),
    settings: Object.fromEntries(
      config
        .flatMap((section) => Object.keys(section.properties ?? {}))
        .map((key) => [key, key.replace(SETTING_PREFIX, "")]),
    ),
  };
}

/** Added and removed entries per kind, as [id, label] pairs. */
function diffNames(before, after) {
  const out = {};
  for (const kind of Object.keys(after)) {
    const was = before[kind] ?? {};
    const now = after[kind];
    out[kind] = {
      added: Object.entries(now).filter(([id]) => !(id in was)),
      removed: Object.entries(was).filter(([id]) => !(id in now)),
    };
  }
  return out;
}

/** Labels the docs never mention (case-insensitive), and removed ones they still do. */
function docsGaps(diff, docsText) {
  const text = docsText.toLowerCase();
  const mentioned = ([id, label]) =>
    text.includes(String(label).toLowerCase()) ||
    text.includes(id.toLowerCase());
  const gaps = { undocumented: [], stale: [] };
  for (const [kind, { added, removed }] of Object.entries(diff)) {
    for (const e of added)
      if (!mentioned(e))
        gaps.undocumented.push({ kind, id: e[0], label: e[1] });
    for (const e of removed)
      if (mentioned(e)) gaps.stale.push({ kind, id: e[0], label: e[1] });
  }
  return gaps;
}

/** `**Status**: Implemented (YYYY-MM-DD)` dated on or after `since`, plus anything "In validation". */
function specsSince(specs, since) {
  return specs.filter(({ status }) => {
    const m = /Implemented \((\d{4}-\d{2}-\d{2})\)/.exec(status ?? "");
    return m ? m[1] >= since : /In validation/.test(status ?? "");
  });
}

/** Pages with no `rewrites` entry in the VitePress config: built, but unreachable from the sidebar. */
function unroutedPages(pages, configText) {
  return pages.filter(
    (p) => !/(^|\/)index\.md$/.test(p) && !configText.includes(`'${p}'`),
  );
}

/** True when CHANGELOG's [Unreleased] section has no entries. */
function unreleasedEmpty(changelog) {
  const m = /## \[Unreleased\][^\n]*\n([\s\S]*?)\n## \[/.exec(changelog);
  if (!m) return true;
  return !m[1].replace(/_Nothing yet\._|---/g, "").trim();
}

function formatReport(r) {
  const lines = [
    `# Docs delta`,
    ``,
    `Window: ${r.since} (${r.sinceDate}) to ${r.head}. ${r.commits.length} commits.`,
    ``,
    `## Specs implemented or in validation since ${r.sinceDate}`,
    ...(r.specs.length
      ? r.specs.map((s) => `- ${s.dir}: ${s.status.slice(0, 90)}`)
      : ["- none"]),
    ``,
    `## Contributed names`,
  ];
  for (const [kind, { added, removed }] of Object.entries(r.diff)) {
    if (added.length)
      lines.push(`- ${kind} added: ${added.map((e) => e[1]).join(", ")}`);
    if (removed.length)
      lines.push(`- ${kind} removed: ${removed.map((e) => e[1]).join(", ")}`);
  }
  lines.push(
    ``,
    `## Docs gaps`,
    ...r.unrouted.map(
      (p) => `- no rewrites/sidebar entry in .vitepress/config.mts: ${p}`,
    ),
    ...(r.gaps.undocumented.length || r.gaps.stale.length
      ? [
          ...r.gaps.undocumented.map(
            (g) => `- not in docs/site: ${g.kind} ${g.label}`,
          ),
          ...r.gaps.stale.map(
            (g) => `- removed but still in docs/site: ${g.kind} ${g.label}`,
          ),
        ]
      : ["- none found by name (behaviour changes still need reading)"]),
    ``,
    `## Changed since the refresh`,
    `- docs/site pages: ${r.changedDocs.join(", ") || "none"}`,
    `- capture groups: ${r.changedGroups.join(", ") || "none"}`,
    `- UI source files: ${r.uiFiles} (src/webview, src/features, src/editor)`,
    `- CHANGELOG [Unreleased]: ${r.unreleasedEmpty ? "EMPTY, ask for or draft entries" : "has entries"}`,
    ``,
    `## Deck numbers`,
    ...Object.entries(r.deck).map(([k, v]) => `- ${k}: ${v}`),
    ``,
    `## Commits (no merges)`,
    ...r.commits.slice(0, 80).map((c) => `- ${c}`),
  );
  if (r.commits.length > 80) lines.push(`- … ${r.commits.length - 80} more`);
  return lines.join("\n");
}

module.exports = {
  readRefreshMarker,
  writeRefreshMarker,
  contributedNames,
  diffNames,
  docsGaps,
  specsSince,
  unreleasedEmpty,
  unroutedPages,
  formatReport,
};
