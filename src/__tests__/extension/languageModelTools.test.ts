/**
 * Regression tests for languageModelTools package.json contributions and
 * the resolveDoc disambiguation logic in db-client.ts.
 *
 * Guards against:
 * - Missing toolReferenceName on canBeReferencedInPrompt tools (VS Code runtime error)
 * - Wrong tool count (accidental deletion or duplicate)
 * - Stale tool names after a rename
 * - resolveDoc silently picking the wrong doc when filenames are not unique
 *
 * Note (spec 094): JIRA/Confluence tools were removed from this surface.
 * They are now served by mcp-atlassian via "MCP: Register Atlassian MCP Server".
 * Only flow_* tools remain (spec 166 merged them to one per question).
 */
import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import packageJson from "../../../package.json";
import { registerLanguageModelTools } from "../../features/llm/languageModelTools";
import {
  normalizeDocParam,
  resolveDoc as resolveDocCore,
  type GraphDocument,
  type GraphSnapshot,
} from "../../core/graph";

const lmToolsSource = fs.readFileSync(
  path.resolve(__dirname, "../../../src/features/llm/languageModelTools.ts"),
  "utf-8",
);

interface LmToolContribution {
  name: string;
  toolReferenceName?: string;
  displayName?: string;
  canBeReferencedInPrompt?: boolean;
  [key: string]: unknown;
}

const EXPECTED_TOOLS = [
  // Spec 166: one tool per question.
  "flow_search_docs",
  "flow_list_docs",
  "flow_get_vault_overview",
  "flow_get_doc",
  "flow_list_review_comments",
  "flow_get_neighbourhood",
  "flow_get_blast_radius",
  "flow_find_issues",
  "flow_get_editor_context",
  "flow_validate_markdown",
  "flow_validate_diagram",
  "flow_get_diagram",
  "flow_get_diagram_syntax",
  "flow_fix_broken_link",
  "flow_add_tag",
  "flow_set_property",
  "flow_create_note_from_template",
  // Spec 165
  "flow_semantic_search",
  // Spec 169
  "flow_search_icons",
];

describe("languageModelTools package.json contributions", () => {
  const tools: LmToolContribution[] =
    (packageJson.contributes as { languageModelTools?: LmToolContribution[] })
      ?.languageModelTools ?? [];

  test("exactly the expected tools are declared (spec 166)", () => {
    expect(tools.length).toBe(EXPECTED_TOOLS.length);
  });

  test("all expected tool names are present", () => {
    const names = tools.map((t) => t.name);
    for (const expected of EXPECTED_TOOLS) {
      expect(names).toContain(expected);
    }
  });

  // A tool declared in package.json but never registered via
  // vscode.lm.registerTool is a silent no-op at runtime. languageModelTools.ts
  // keys its handler map by ToolName and registers every handler, so each
  // declared tool must have a handler there (toolParity.test.ts also captures
  // the actual registrations).
  test("every declared tool has a handler in languageModelTools.ts", () => {
    for (const tool of tools) {
      expect(lmToolsSource).toMatch(new RegExp(`\\b${tool.name}\\s*:`));
    }
  });

  test("no old flow tool names remain (regression: rename not missed)", () => {
    const names = tools.map((t) => t.name);
    const oldNames = [
      "flow_find_docs",
      "flow_find_docs_by_tag",
      "flow_find_orphaned_docs",
      "flow_get_vault_stats",
      // Merged in spec 166.
      "flow_get_docs_by_tag",
      "flow_get_docs_by_property",
      "flow_get_connected_docs",
      "flow_get_doc_info",
      "flow_get_doc_links",
      "flow_list_tags",
      "flow_list_properties",
      "flow_find_broken_links",
      "flow_find_isolated_docs",
    ];
    for (const old of oldNames) {
      expect(names).not.toContain(old);
    }
  });

  // Regression (spec 094): JIRA/Confluence tools were moved to mcp-atlassian.
  // They must not be re-added to the LM tool surface without also re-implementing
  // the TypeScript handlers that were deleted.
  test("JIRA/Confluence tools are absent (served by mcp-atlassian since spec 094)", () => {
    const names = tools.map((t) => t.name);
    const atlassianTools = [
      "jira_search",
      "jira_get_projects",
      "jira_get_issue",
      "jira_create_issue",
      "jira_update_issue",
      "jira_transition_issue",
      "confluence_fetch_page",
      "confluence_get_child_pages",
    ];
    for (const tool of atlassianTools) {
      expect(names).not.toContain(tool);
    }
  });

  test.each(tools)(
    "$name: canBeReferencedInPrompt=true requires toolReferenceName",
    (tool) => {
      if (tool.canBeReferencedInPrompt) {
        expect(tool.toolReferenceName).toBeDefined();
        expect(typeof tool.toolReferenceName).toBe("string");
        expect((tool.toolReferenceName as string).length).toBeGreaterThan(0);
      }
    },
  );

  test.each(tools)(
    "$name: toolReferenceName must be lowercase alphanumeric with hyphens only",
    (tool) => {
      if (tool.toolReferenceName !== undefined) {
        expect(tool.toolReferenceName).toMatch(/^[a-z0-9-]+$/);
      }
    },
  );

  test.each(tools)("$name: name must be non-empty string", (tool) => {
    expect(typeof tool.name).toBe("string");
    expect(tool.name.length).toBeGreaterThan(0);
  });
});

// ── The real resolver from the graph core ───────────────────────────────────
// These used to be inline copies "mirroring db-client logic", so a regression
// in the shared resolver could never fail this suite.

type GraphJson = Pick<GraphSnapshot, "documents">;

const EMPTY_GRAPH: GraphSnapshot = {
  meta: {
    version: 7,
    generator: "test",
    workspace: "",
    generated: "",
    documentCount: 0,
    linkCount: 0,
    brokenLinkCount: 0,
    tagCount: 0,
    orphanCount: 0,
  },
  documents: {},
  tagIndex: {},
  orphans: [],
  brokenLinks: [],
};

function resolveDoc(graph: GraphJson, doc: string) {
  return resolveDocCore({ ...EMPTY_GRAPH, documents: graph.documents }, doc);
}

const makeEntry = (title: string): GraphDocument => ({
  title,
  hash: "",
  indexed: "",
  outgoing: [],
  incoming: [],
  tags: [],
  properties: {},
});

// ─────────────────────────────────────────────────────────────────────────────

describe("normalizeDocParam", () => {
  test("strips workspace prefix from absolute path", () => {
    expect(
      normalizeDocParam("/Users/me/vault/folder/doc.md", "/Users/me/vault"),
    ).toBe("folder/doc.md");
  });

  test("strips workspace prefix when workspace has trailing slash", () => {
    expect(
      normalizeDocParam("/Users/me/vault/doc.md", "/Users/me/vault/"),
    ).toBe("doc.md");
  });

  test("strips workspace prefix from deeply nested absolute path", () => {
    const ws = "/Users/542426192/Documents/GitHub/kay0-payops-docs";
    const abs = `${ws}/requirements/initiatives/prd/10B_AI-Summarization-Guidance.md`;
    expect(normalizeDocParam(abs, ws)).toBe(
      "requirements/initiatives/prd/10B_AI-Summarization-Guidance.md",
    );
  });

  test("leaves vault-relative path unchanged", () => {
    expect(normalizeDocParam("folder/doc.md", "/Users/me/vault")).toBe(
      "folder/doc.md",
    );
  });

  test("leaves bare filename unchanged", () => {
    expect(normalizeDocParam("README", "/Users/me/vault")).toBe("README");
  });

  test("returns doc unchanged when workspace is empty", () => {
    expect(normalizeDocParam("/Users/me/vault/doc.md", "")).toBe(
      "/Users/me/vault/doc.md",
    );
  });

  test("handles Windows-style backslash paths", () => {
    expect(normalizeDocParam("C:\\vault\\folder\\doc.md", "C:\\vault")).toBe(
      "folder/doc.md",
    );
  });
});

describe("resolveDoc disambiguation (db-client)", () => {
  test("exact vault-relative path match always wins", () => {
    const graph: GraphJson = {
      documents: {
        "a/README.md": makeEntry("README"),
        "b/README.md": makeEntry("README"),
      },
    };
    const r = resolveDoc(graph, "a/README.md");
    expect(r.status).toBe("found");
    expect((r as { path: string }).path).toBe("a/README.md");
  });

  test("unique stem resolves to found", () => {
    const graph: GraphJson = {
      documents: { "folder/my-doc.md": makeEntry("My Doc") },
    };
    const r = resolveDoc(graph, "my-doc");
    expect(r.status).toBe("found");
    expect((r as { path: string }).path).toBe("folder/my-doc.md");
  });

  test("duplicate stems return ambiguous with all matches", () => {
    const graph: GraphJson = {
      documents: {
        "a/README.md": makeEntry("README"),
        "b/README.md": makeEntry("README"),
      },
    };
    const r = resolveDoc(graph, "README");
    expect(r.status).toBe("ambiguous");
    expect((r as { matches: string[] }).matches).toEqual([
      "a/README.md",
      "b/README.md",
    ]);
  });

  test("duplicate titles return ambiguous", () => {
    const graph: GraphJson = {
      documents: {
        "a/intro.md": makeEntry("Introduction"),
        "b/intro.md": makeEntry("Introduction"),
      },
    };
    const r = resolveDoc(graph, "Introduction");
    expect(r.status).toBe("ambiguous");
  });

  test("no match returns not_found", () => {
    const graph: GraphJson = { documents: { "a/foo.md": makeEntry("Foo") } };
    expect(resolveDoc(graph, "bar").status).toBe("not_found");
  });

  test("stem fix: absolute path input does not pollute stem match (regression)", () => {
    // Before the fix, stem was the full path — so this would return not_found
    // because "/users/.../folder/doc" !== "doc". After fix, stem = "doc".
    const graph: GraphJson = {
      documents: { "folder/doc.md": makeEntry("Doc") },
    };
    const abs = "/Users/me/vault/folder/doc.md";
    const normalized = normalizeDocParam(abs, "/Users/me/vault");
    const r = resolveDoc(graph, normalized);
    expect(r.status).toBe("found");
    expect((r as { path: string }).path).toBe("folder/doc.md");
  });
});

describe("normalizeDocParam + resolveDoc: duplicate filenames", () => {
  const graph: GraphJson = {
    documents: {
      "README.md": makeEntry("README"),
      "folder-a/README.md": makeEntry("README"),
      "folder-b/README.md": makeEntry("README"),
    },
  };
  const workspace = "/Users/me/vault";

  test("absolute path to root README → exact match (no false ambiguity)", () => {
    const doc = normalizeDocParam(`${workspace}/README.md`, workspace);
    expect(doc).toBe("README.md");
    const r = resolveDoc(graph, doc);
    expect(r.status).toBe("found");
    expect((r as { path: string }).path).toBe("README.md");
  });

  test("absolute path to folder-a README → exact match (not ambiguous)", () => {
    const doc = normalizeDocParam(`${workspace}/folder-a/README.md`, workspace);
    expect(doc).toBe("folder-a/README.md");
    const r = resolveDoc(graph, doc);
    expect(r.status).toBe("found");
    expect((r as { path: string }).path).toBe("folder-a/README.md");
  });

  test('bare "README" → correctly ambiguous (all three returned)', () => {
    const r = resolveDoc(graph, "README");
    expect(r.status).toBe("ambiguous");
    expect((r as { matches: string[] }).matches).toHaveLength(3);
  });

  test('vault-relative path "folder-b/README.md" → exact match', () => {
    const r = resolveDoc(graph, "folder-b/README.md");
    expect(r.status).toBe("found");
    expect((r as { path: string }).path).toBe("folder-b/README.md");
  });
});

describe("languageModelTools.ts logging", () => {
  it("logs a tool-registration failure through the shared logger, scoped to [Flow][LLM]", () => {
    expect(lmToolsSource).not.toContain("console.warn");
    const section = lmToolsSource.slice(
      lmToolsSource.indexOf("Failed to register LM tool") - 100,
      lmToolsSource.indexOf("Failed to register LM tool") + 150,
    );
    expect(section).toContain("logWarn(");
    expect(section).toContain('"[Flow][LLM]"');
  });

  it("imports logInfo and logWarn from the shared logger", () => {
    expect(lmToolsSource).toMatch(
      /import\s*{\s*logInfo,\s*logWarn\s*}\s*from\s*"\.\.\/\.\.\/core\/logger"/,
    );
  });

  it("logs every message through the shared logger, never console", () => {
    expect(lmToolsSource).not.toMatch(/\bconsole\./);
    expect(lmToolsSource).toContain('logInfo("[Flow][LLM]"');
  });

  it("skips tools already registered by another installed extension", () => {
    const lm = vscode.lm as unknown as {
      registerTool?: jest.Mock;
      tools?: readonly { name: string }[];
    };
    const originalRegisterTool = lm.registerTool;
    const originalTools = lm.tools;
    const registerTool = jest.fn(() => ({ dispose: jest.fn() }));
    lm.registerTool = registerTool;
    lm.tools = [{ name: "flow_search_docs" }];
    try {
      registerLanguageModelTools({
        subscriptions: [],
        extensionPath: "",
      } as unknown as vscode.ExtensionContext);
      expect(registerTool).not.toHaveBeenCalledWith(
        "flow_search_docs",
        expect.anything(),
      );
      expect(registerTool).toHaveBeenCalledWith(
        "flow_list_docs",
        expect.anything(),
      );
    } finally {
      lm.registerTool = originalRegisterTool;
      lm.tools = originalTools;
    }
  });
});
