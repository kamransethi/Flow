import type { PageDef } from "../settingsPageTypes";

export const indexerPage: PageDef = {
  id: "indexer",
  label: "Index",
  icon: "database",
  title: "Index and graph",
  description:
    "Choose which workspace files are indexed for wikilinks, backlinks, search and the knowledge graph, and whether agents get semantic search.",
  keywords: [
    "indexer",
    "graph",
    "knowledge graph",
    "search",
    "backlinks",
    "semantic",
    "embeddings",
    "vector",
  ],
  groups: [
    {
      title: "Knowledge graph",
      section: "knowledgeGraph",
      items: [
        {
          key: "indexer.enabled",
          label: "Enable knowledge graph",
          description:
            "Indexes the workspace for wikilinks, backlinks, search and the graph tools. Fast; keep it on. Reload the window after changing.",
          type: "toggle",
          keywords: ["indexer", "knowledge graph", "backlinks"],
        },
      ],
    },
    {
      title: "Full-text search",
      items: [
        {
          key: "indexer.fullTextSearch",
          label: "Full-text search",
          description:
            "Indexes the text of .md, .csv and .txt files so search and agents can find words inside notes. Uses more memory and slows the first scan in large folders. Off by default.",
          type: "toggle",
          keywords: ["full-text", "search", "body", "text"],
        },
      ],
    },
    {
      title: "Semantic search",
      section: "semanticSearch",
      items: [
        {
          key: "indexer.semantic.enabled",
          label: "Enable semantic search",
          description:
            "Builds a local vector index so agents can find notes by meaning. Downloads a 24 MB model once; the first build can take several minutes and uses up to 4 CPU cores. Off by default.",
          type: "toggle",
          keywords: ["semantic", "vector", "embeddings", "meaning"],
        },
      ],
    },
    {
      title: "File types",
      items: [
        {
          key: "indexer.indexedFileTypes",
          label: "Indexed file types",
          description:
            "File extensions included in indexing, each starting with a dot. Example: .md, .csv, .txt, .html, .drt",
          type: "text",
          format: "list",
          listItem: "fileExtension",
          placeholder: ".md, .csv, .txt, .html",
          keywords: ["extensions"],
        },
      ],
    },
    {
      title: "Exclusion rules",
      items: [
        {
          key: "indexer.skipHiddenFolders",
          label: "Skip hidden folders",
          description:
            "Exclude folders starting with a dot (for example .git, .vscode, .specify) from indexing.",
          type: "toggle",
          keywords: ["dotfiles", "ignore"],
        },
      ],
    },
  ],
};
