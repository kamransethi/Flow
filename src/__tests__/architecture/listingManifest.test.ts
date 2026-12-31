/** @jest-environment node */
/**
 * Spec 227 listing metadata, README claims and provenance guards. These values
 * are published verbatim to the VS Code Marketplace and Open VSX, so they must
 * stay within registry limits and match the approved decisions.
 */
import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";

const root = path.resolve(__dirname, "../../..");
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");
const pkg = JSON.parse(read("package.json")) as {
  name: string;
  displayName: string;
  description: string;
  version: string;
  publisher: string;
  author?: { name?: string };
  license: string;
  icon: string;
  galleryBanner?: { color?: string; theme?: string };
  repository?: { type?: string; url?: string };
  bugs?: { url?: string };
  homepage?: string;
  qna?: string;
  pricing?: string;
  categories?: string[];
  keywords?: string[];
  contributes: { chatParticipants?: { name?: string }[] };
};
const nls = JSON.parse(read("package.nls.json")) as Record<string, string>;
const readme = read("README.md");
const thirdParty = read("THIRD_PARTY_LICENSES.md");
const security = read("SECURITY.md");
const license = read("LICENSE.md");

const DISPLAY_NAME =
  "Flow Studio - Visual Markdown, Diagrams and Knowledge Management";
const ALLOWED_CATEGORIES = [
  "Programming Languages",
  "Snippets",
  "Linters",
  "Themes",
  "Debuggers",
  "Formatters",
  "Keymaps",
  "SCM Providers",
  "Other",
  "Extension Packs",
  "Language Packs",
  "Data Science",
  "Machine Learning",
  "Visualization",
  "Notebooks",
  "Education",
  "Testing",
];

describe("listing manifest (spec 227)", () => {
  it("uses the verbatim display name and a differentiator description", () => {
    expect(pkg.displayName).toBe("%displayName%");
    expect(nls.displayName).toBe(DISPLAY_NAME);
    expect(nls.displayName).toHaveLength(64);
    expect(nls.description).toMatch(
      /Visual\/WYSIWYG Markdown editor for VS Code/,
    );
    expect(nls.description).toMatch(/plain Markdown in Git/);
    expect(nls.description).toMatch(/local-first/i);
    expect(nls.description).toMatch(/knowledge graph/i);
    expect(nls.description).toMatch(/CLI\/MCP/);
    expect(nls.description.length).toBeLessThanOrEqual(250);
  });

  it("keeps the package identity and listing links", () => {
    expect(pkg.name).toBe("gpt-ai-markdown-editor");
    expect(pkg.publisher).toBe("kamransethi");
    expect(pkg.author?.name).toBe("Flow contributors");
    expect(pkg.license).toBe("AGPL-3.0");
    expect(pkg.homepage).toBe("https://kamransethi.github.io/Flow/");
    expect(pkg.repository).toEqual({
      type: "git",
      url: "https://github.com/kamransethi/Flow",
    });
    expect(pkg.bugs?.url).toBe("https://github.com/kamransethi/Flow/issues");
    expect(pkg.qna).toBe("https://github.com/kamransethi/Flow/discussions");
    expect(pkg.pricing).toBe("Free");
  });

  it("uses specific categories, not Other-first", () => {
    expect(pkg.categories?.[0]).toBe("Programming Languages");
    expect(pkg.categories).toContain("Visualization");
    expect(pkg.categories).not.toContain("Other");
    for (const category of pkg.categories ?? []) {
      expect(ALLOWED_CATEGORIES).toContain(category);
    }
  });

  it("keeps at most 30 unique keywords with the required terms", () => {
    const keywords = pkg.keywords ?? [];
    expect(keywords.length).toBeLessThanOrEqual(30);
    expect(new Set(keywords).size).toBe(keywords.length);
    for (const required of [
      "wysiwyg",
      "visual markdown editor",
      "diagrams",
      "mermaid",
      "excalidraw",
      "drawio",
      "knowledge base",
      "wikilinks",
      "knowledge graph",
      "office",
      "pdf",
      "spreadsheet",
      "git",
      "local-first",
      "ai agents",
    ]) {
      expect(keywords).toContain(required);
    }
  });

  it("sets a dark brand gallery banner", () => {
    expect(pkg.galleryBanner).toEqual({ color: "#161617", theme: "dark" });
  });

  it("ships Icon C as a square 1024px icon", () => {
    expect(pkg.icon).toBe("icon.png");
    const icon = fs.readFileSync(path.join(root, "icon.png"));
    expect(icon.readUInt32BE(16)).toBe(1024);
    expect(icon.readUInt32BE(20)).toBe(1024);
    const source = fs.readFileSync(
      path.join(
        root,
        "specs/227-tier1-listing-fix/assets/flow-icon-c-1024.png",
      ),
    );
    const hash = (data: Buffer) =>
      crypto.createHash("sha256").update(data).digest("hex");
    expect(hash(icon)).toBe(hash(source));
  });

  it("names the chat participant consistently with the README", () => {
    expect(pkg.contributes.chatParticipants?.[0]?.name).toBe("flow");
    expect(readme).toContain("`@flow` chat participant");
  });
});

describe("README listing polish (spec 227)", () => {
  it("gives every Markdown image alt text and an existing local target", () => {
    const images = [...readme.matchAll(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g)];
    expect(images.length).toBeGreaterThan(0);
    for (const [, alt, target] of images) {
      expect(alt.trim()).not.toBe("");
      if (!/^(?:https?:)?\/\//i.test(target)) {
        expect(fs.existsSync(path.join(root, target))).toBe(true);
      }
    }
  });

  it("offers the website, issue tracker, discussions, security and changelog", () => {
    for (const target of [
      "https://kamransethi.github.io/Flow/?ref=readme",
      "https://github.com/kamransethi/Flow/issues/new",
      "https://github.com/kamransethi/Flow/discussions",
      "https://github.com/kamransethi/Flow/discussions/categories/q-a",
      "https://github.com/kamransethi/Flow/blob/develop/SECURITY.md",
      "https://github.com/kamransethi/Flow/blob/develop/CHANGELOG.md",
      "https://github.com/kamransethi/Flow/blob/develop/THIRD_PARTY_LICENSES.md",
    ]) {
      expect(readme).toContain(target);
    }
    expect(readme).toContain("## Try Flow in 2 minutes");
    expect(readme).toContain("issues/new");
    expect(readme).not.toMatch(
      /mailto:|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i,
    );
  });

  it("makes no unverified hype or comparison-table claims", () => {
    // employer name split so the guard does not reintroduce it
    expect(readme).not.toMatch(
      new RegExp(
        "\\b" +
          "R" +
          "B" +
          "C" +
          "\\b|world'?s best|thousands of|#1\\b|Obsidian",
        "i",
      ),
    );
  });

  it("omits upstream attribution from the README while keeping the MIT notice", () => {
    expect(readme).not.toMatch(/Markdown For Humans|concretios/i);
    expect(readme).not.toContain("github.com/concretios");
    expect(thirdParty).toContain("## Upstream project");
    expect(thirdParty).toContain("Copyright (c) 2025-2026 Concret.io");
    expect(thirdParty).toContain("MIT License");
    expect(thirdParty).not.toMatch(/Markdown For Humans|concretios/i);
    expect(license.split("\n")[0]).toBe("Copyright (C) 2026 Flux Software");
  });

  it("aligns SECURITY.md with calendar versions", () => {
    expect(security).toContain("Latest 2026 calendar release");
    expect(security).not.toContain("3.x (current)");
  });
});
