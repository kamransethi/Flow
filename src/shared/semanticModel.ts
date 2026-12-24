/**
 * The embedding model behind semantic search (spec 165 part B) and the
 * status the host reports for the semantic index. Pure data shared by the
 * host, the MCP server and the webview.
 */

export const SEMANTIC_MODEL = {
  id: "Xenova/all-MiniLM-L6-v2",
  revision: "751bff37182d3f1213fa05d7196b954e230abad9",
  dtype: "q8",
  dimensions: 384,
  maxTokens: 256,
  /** Relative path → SHA-256, copied from `flow-assets/models/manifest.json`. */
  files: {
    "config.json":
      "7135149f7cffa1a573466c6e4d8423ed73b62fd2332c575bf738a0d033f70df7",
    "tokenizer.json":
      "da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0",
    "tokenizer_config.json":
      "9261e7d79b44c8195c1cada2b453e55b00aeb81e907a6664974b4d7776172ab3",
    "onnx/model_quantized.onnx":
      "afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1",
  } as Readonly<Record<string, string>>,
  baseUrl: "https://huggingface.co/",
} as const;

export type SemanticPhase =
  "off" | "downloading" | "indexing" | "ready" | "error";

export interface SemanticIndexStatus {
  phase: SemanticPhase;
  downloadedBytes?: number;
  totalBytes?: number;
  /** Files indexed so far in the running sync. */
  indexDone?: number;
  indexTotal?: number;
  files: number;
  chunks: number;
  sizeBytes: number;
  model: string;
  /** ISO time of the last completed index write. */
  updatedAt?: string;
  error?: string;
}

const PHASE_LABELS: Record<SemanticPhase, string> = {
  off: "Off",
  downloading: "Downloading model",
  indexing: "Indexing",
  ready: "Ready",
  error: "Error",
};

/** User-facing label for the status's phase. */
export function semanticPhaseLabel(
  status: Pick<SemanticIndexStatus, "phase">,
): string {
  return PHASE_LABELS[status.phase];
}

/** User-facing model name, e.g. "all-MiniLM-L6-v2 (q8)". */
export function semanticModelLabel(model: string): string {
  if (model !== SEMANTIC_MODEL.id) return model;
  const name = SEMANTIC_MODEL.id.split("/").pop() ?? SEMANTIC_MODEL.id;
  return `${name} (${SEMANTIC_MODEL.dtype})`;
}

/** flow_semantic_search description, the same on the MCP and LM surfaces. */
export const SEMANTIC_SEARCH_TOOL_DESCRIPTION =
  "Search indexed Markdown by meaning (local embeddings) merged with keyword search. " +
  "Use for questions and concepts; use flow_search_docs for exact words. " +
  "Needs Settings → Index → Semantic search turned on in the editor. " +
  "The keyword half needs Settings → Index → Full-text search; without it only meaning matches are returned, with a `note`.";

/** Error text when a workspace has no semantic index (MCP and LM). */
export function semanticNotBuiltMessage(root: string): string {
  return `Semantic index not built for ${root}. Turn on Settings → Index → Semantic search in the editor.`;
}
