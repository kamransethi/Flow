#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "../..");
const DIST = path.join(ROOT, "docs/site/.vitepress/dist");
const BASE = "https://kamransethi.github.io/Flow/";
const GUIDE_REL = "docs/guides/obsidian-alternative-vs-code";
const GUIDE_HTML = path.join(DIST, `${GUIDE_REL}.html`);
const GET_STARTED_HTML = path.join(DIST, "docs/start/get-started.html");
const HOME_HTML = path.join(DIST, "index.html");
const SITEMAP = path.join(DIST, "sitemap.xml");

let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
}

function read(p) {
  return fs.readFileSync(p, "utf8");
}

function count(text, re) {
  return (text.match(re) || []).length;
}

function one(text, re) {
  const m = text.match(re);
  return m ? m[1] : "";
}

const GSC_EXACT = 'name="google-site-verification" content="5rgalADCgoumRJycCzCCaBg8PsuD6pjJSmER9DIwo_4"';
const GC_EXACT =
  '<script async data-goatcounter="https://flowdocs.goatcounter.com/count" src="https://gc.zgo.at/count.js"></script>';

function assertAnalytics(name, html) {
  check(`${name}: one GSC meta`, count(html, new RegExp(GSC_EXACT.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) === 1);
  check(`${name}: one GoatCounter script`, count(html, /<script[^>]*data-goatcounter="https:\/\/flowdocs\.goatcounter\.com\/count"[^>]*>/g) === 1);
  check(`${name}: exact GoatCounter embed`, html.includes(GC_EXACT));
  check(`${name}: one count.js`, count(html, /https:\/\/gc\.zgo\.at\/count\.js/g) === 1);
}

// Sitemap
const sitemap = read(SITEMAP);
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
check("sitemap count is 18", locs.length === 18, `count=${locs.length}`);
const guideUrl = `${BASE}${GUIDE_REL}`;
check("sitemap includes guide URL", locs.includes(guideUrl), guideUrl);
for (const loc of locs) {
  check(`sitemap URL base once: ${loc}`, loc.startsWith(BASE) && loc.indexOf(BASE) === loc.lastIndexOf(BASE));
  const rel = loc.slice(BASE.length).replace(/\/$/, "");
  const htmlPath = rel ? path.join(DIST, `${rel}.html`) : path.join(DIST, "index.html");
  const altPath = rel ? path.join(DIST, rel, "index.html") : htmlPath;
  check(`sitemap URL maps to built page: ${rel || "index"}`, fs.existsSync(htmlPath) || fs.existsSync(altPath));
}

// All built HTML pages: analytics exactly once
function htmlFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "assets") continue;
      out.push(...htmlFiles(p));
    } else if (entry.name.endsWith(".html") && entry.name !== "404.html") out.push(p);
  }
  return out;
}
const pages = htmlFiles(DIST);
check("built HTML page count matches sitemap", pages.length === locs.length, `pages=${pages.length}`);
for (const p of pages) {
  const rel = path.relative(DIST, p).replace(/\\/g, "/");
  const html = read(p);
  assertAnalytics(rel, html);
}

// Guide page
const guide = read(GUIDE_HTML);
const guideText = guide.replace(/<[^>]+>/g, "");
const gsText = read(GET_STARTED_HTML).replace(/<[^>]+>/g, "");
check(
  "guide title",
  one(guide, /<title>([^<]*)<\/title>/) === "Obsidian Alternative in VS Code: Flow vs Obsidian (Honest Comparison) | Flow",
  one(guide, /<title>([^<]*)<\/title>/),
);
check(
  "guide H1",
  one(guide, /<h1[^>]*>([\s\S]*?)<\/h1>/).replace(/<[^>]+>/g, "").trim() ===
    "Obsidian alternative in VS Code: Flow vs Obsidian" ||
    one(guide, /<h1[^>]*>([\s\S]*?)<\/h1>/).includes("Obsidian"),
  one(guide, /<h1[^>]*>([\s\S]*?)<\/h1>/).replace(/<[^>]+>/g, "").trim(),
);
assertAnalytics("guide", guide);
check("guide canonical", one(guide, /rel="canonical" href="([^"]+)"/) === guideUrl);
const guideDesc = one(guide, /<meta name="description" content="([^"]+)"/);
check("guide description <= 160", guideDesc.length > 0 && guideDesc.length <= 160, `len=${guideDesc.length}`);
const events = [...guide.matchAll(/data-goatcounter-event="([^"]+)"/g)].map((m) => m[1]);
check(
  "guide install event attributes",
  events.filter((e) => e === "install-marketplace").length === 2 &&
    events.filter((e) => e === "install-openvsx").length === 2,
  events.join(","),
);
for (const link of [
  "/Flow/docs/writing/writing",
  "/Flow/docs/knowledge/knowledge-and-views",
  "/Flow/docs/documents/office-files",
  "/Flow/docs/diagrams/diagrams",
  "/Flow/docs/ai/ai",
  "/Flow/docs/start/feature-tour",
  "/Flow/docs/start/get-started",
  "/Flow/docs/ai/cli",
]) {
  check(`guide links ${link}`, guide.includes(`href="${link}"`));
}
check(
  "guide install CTA Marketplace href",
  count(
    guide,
    /href="https:\/\/marketplace\.visualstudio\.com\/items\?itemName=kamransethi\.gpt-ai-markdown-editor"[^>]*data-goatcounter-event="install-marketplace"/g,
  ) === 2,
);
check(
  "guide install CTA Open VSX href",
  count(
    guide,
    /href="https:\/\/open-vsx\.org\/extension\/kamransethi\/gpt-ai-markdown-editor"[^>]*data-goatcounter-event="install-openvsx"/g,
  ) === 2,
);
for (const banned of [
  "Editorial appendix",
  "DRAFT ONLY",
  "Fact-check against verified",
  "Pay" + "ments",
  "R" + "B" + "C",
  "1,000 users",
  "world's best",
  "world’s best",
  "Flow Sheets",
  "Antigravity",
  "Cursor",
]) {
  check(`guide omits "${banned}"`, !guide.includes(banned));
}
check("guide keeps Obsidian wins section", guide.includes("Where Obsidian wins"));
check("guide keeps disclosure date", guideText.includes("written on 2026-12-28"));
check("guide keeps 109/12/19 counts", guideText.includes("109 commands, 12 custom editors and 19 language-model tools"));
check("guide keeps CLI sentence", guide.includes("flow mcp") && guide.includes("v2026.12.2701"));
check("guide keeps read-only Word/PowerPoint", guideText.includes("Word and PowerPoint are read-only viewers"));

// get-started
const gs = read(GET_STARTED_HTML);
check(
  "get-started title",
  one(gs, /<title>([^<]*)<\/title>/) === "Install Flow Studio: Visual Markdown Editor for VS Code | Flow",
  one(gs, /<title>([^<]*)<\/title>/),
);
check(
  "get-started H1",
  one(gs, /<h1[^>]*>([\s\S]*?)<\/h1>/).replace(/<[^>]+>/g, "").trim().includes("Install Flow Studio"),
  one(gs, /<h1[^>]*>([\s\S]*?)<\/h1>/).replace(/<[^>]+>/g, "").trim(),
);
assertAnalytics("get-started", gs);
check("get-started no old display name", !gs.includes("Flow Markdown Editor"));
check(
  "get-started keeps Marketplace link",
  gs.includes("https://marketplace.visualstudio.com/items?itemName=kamransethi.gpt-ai-markdown-editor"),
);
check(
  "get-started keeps Open VSX link",
  gs.includes("https://open-vsx.org/extension/kamransethi/gpt-ai-markdown-editor"),
);
check("get-started Next steps links guide", gs.includes(`href="/Flow/docs/guides/obsidian-alternative-vs-code"`));
check(
  "get-started keeps install commands",
  gsText.includes("code --install-extension kamransethi.gpt-ai-markdown-editor") &&
    gsText.includes("https://kamransethi.github.io/Flow/install.sh") &&
    gsText.includes("https://kamransethi.github.io/Flow/install.ps1"),
);

// Homepage
const home = read(HOME_HTML);
assertAnalytics("home", home);
check("home install event attributes", count(home, /data-goatcounter-event=/g) === 5, `count=${count(home, /data-goatcounter-event=/g)}`);
check("home JSON-LD names Flow Studio", home.includes('"name":"Flow Studio"'));
check("home no old display name", !home.includes("Flow Markdown Editor"));

// Knowledge page
const knowledge = read(path.join(DIST, "docs/knowledge/knowledge-and-views.html"));
check("knowledge page links guide", knowledge.includes('href="/Flow/docs/guides/obsidian-alternative-vs-code"'));
check("knowledge page analytics", count(knowledge, new RegExp(GSC_EXACT, "g")) === 1);

// Releases page
const releases = read(path.join(DIST, "releases/index.html"));
check("releases page no old display name", !releases.includes("Flow Markdown Editor"));

// Docs home
const docsHome = read(path.join(DIST, "docs/index.html"));
check("docs home H1 Flow Studio", one(docsHome, /<h1[^>]*>([\s\S]*?)<\/h1>/).includes("Flow Studio"));

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log(`\nALL PASS (${locs.length} sitemap URLs, ${pages.length} built pages)`);
