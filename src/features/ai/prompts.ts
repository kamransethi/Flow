import * as vscode from "vscode";
import { confirmModal } from "../../core/notifications";
import type { QuickPrompt } from "../../shared/quickPromptsModel";

// ── Data model ────────────────────────────────────────────────────────────────

export type { QuickPrompt };

const STORAGE_FILE = "quick-prompts.json";

const DEFAULT_SELECTION_PROMPTS: readonly QuickPrompt[] = [
  {
    name: "Table-ize",
    icon: "table",
    scope: "selection",
    prompt: "Convert the following text into a table format:",
    systemPrompt: "",
  },
  {
    name: "Rephrase",
    icon: "sync",
    scope: "selection",
    prompt: "Rephrase the following text while preserving its meaning:",
    systemPrompt: "",
  },
  {
    name: "Shorten",
    icon: "fold",
    scope: "selection",
    prompt:
      "Make the following text more concise without losing key information:",
    systemPrompt: "",
  },
  {
    name: "More Formal",
    icon: "edit",
    scope: "selection",
    prompt: "Rewrite the following text in a more formal, professional tone:",
    systemPrompt: "",
  },
  {
    name: "More Casual",
    icon: "comment",
    scope: "selection",
    prompt: "Rewrite the following text in a more casual, conversational tone:",
    systemPrompt: "",
  },
  {
    name: "Bulletize",
    icon: "list-unordered",
    scope: "selection",
    prompt:
      "Convert the following text into a bulleted list (use markdown - bullets):",
    systemPrompt: "",
  },
];

const DEFAULT_PROMPTS: readonly QuickPrompt[] = [
  {
    name: "Summarize",
    icon: "sparkle",
    scope: "document",
    prompt:
      "Produce a clear, structured summary that helps the reader quickly understand the content. Use this format:\n# Summary\nA 2-3 sentence overview.\n\n## Key Points\n- Bullet point for each major concept.\n\nKeep it concise (under 500 words). Do NOT include markdown code fences.",
    systemPrompt:
      "You are a document analysis assistant embedded in a markdown editor. The user will give you the full text of a technical document.",
  },
  {
    name: "Clarify",
    icon: "checklist",
    scope: "document",
    prompt: `Perform a structured ambiguity and consistency scan of this document using the following taxonomy. For each category, assess whether the document is Clear, Partial, or Missing, then report ONLY categories that are Partial or Missing.

Categories to evaluate:
1. **Functional Scope & Behavior** — Core goals, success criteria, explicit out-of-scope declarations
2. **Domain & Data Model** — Entities, attributes, relationships, identity rules, state transitions
3. **Interaction & UX Flow** — User journeys, error/empty/loading states, accessibility notes
4. **Non-Functional Quality Attributes** — Performance targets, scalability, reliability, security, observability
5. **Integration & External Dependencies** — External services, failure modes, data formats, versioning
6. **Edge Cases & Failure Handling** — Negative scenarios, rate limiting, conflict resolution
7. **Constraints & Tradeoffs** — Technical constraints, rejected alternatives, explicit tradeoffs
8. **Terminology & Consistency** — Inconsistent terms, undefined jargon, ambiguous adjectives ("robust", "intuitive") lacking quantification
9. **Completion Signals** — Acceptance criteria testability, measurable definition of done
10. **Unresolved Items** — TODO markers, placeholders, open questions

Output format:
# Document Clarity Report

## Issues Found
For each issue, output:
- **[Category]**: Description of the ambiguity or inconsistency
  - **Location**: Quote or reference the relevant section
  - **Action required**: Specific, concrete recommendation to resolve it

## Summary
- Total categories assessed: 10
- Clear: N | Partial: N | Missing: N
- Overall assessment: one sentence

Rules:
- Be specific — quote the problematic text when possible
- Focus on issues that would cause misaligned implementation or failed acceptance tests
- Do NOT ask questions — state what needs to be addressed
- If no issues are found, report "No critical ambiguities detected" and suggest proceeding
- Keep the report under 600 words`,
    systemPrompt:
      "You are a rigorous document reviewer embedded in a markdown editor. Your job is to find inconsistencies, ambiguities, missing information, and unresolved decisions in documents. You report findings as actionable items the author must address. You never ask the user questions — you tell them what to fix.",
  },
] as const;

/** What "Reset to defaults" restores, in display order. */
export const DEFAULT_QUICK_PROMPTS: readonly QuickPrompt[] = [
  ...DEFAULT_PROMPTS,
  ...DEFAULT_SELECTION_PROMPTS,
];

// ── Storage helpers ───────────────────────────────────────────────────────────

function storageUri(ctx: vscode.ExtensionContext): vscode.Uri {
  return vscode.Uri.joinPath(ctx.globalStorageUri, STORAGE_FILE);
}

async function ensureStorageDir(ctx: vscode.ExtensionContext): Promise<void> {
  try {
    await vscode.workspace.fs.createDirectory(ctx.globalStorageUri);
  } catch {
    // already exists
  }
}

// ── CRUD ──────────────────────────────────────────────────────────────────────

export async function loadQuickPrompts(
  ctx: vscode.ExtensionContext,
): Promise<QuickPrompt[]> {
  const uri = storageUri(ctx);
  try {
    const raw = await vscode.workspace.fs.readFile(uri);
    const parsed = JSON.parse(Buffer.from(raw).toString("utf8"));
    if (Array.isArray(parsed)) {
      const prompts = parsed as QuickPrompt[];
      // One-time migration: seed default selection prompts if none exist yet
      if (!prompts.some((p) => p.scope === "selection")) {
        const seeded = [...prompts, ...DEFAULT_SELECTION_PROMPTS];
        await saveQuickPrompts(ctx, seeded);
        return seeded;
      }
      return prompts;
    }
  } catch {
    // File doesn't exist yet — seed with all defaults
  }
  const defaults = [...DEFAULT_QUICK_PROMPTS];
  await saveQuickPrompts(ctx, defaults);
  return defaults;
}

export async function saveQuickPrompts(
  ctx: vscode.ExtensionContext,
  prompts: QuickPrompt[],
): Promise<void> {
  await ensureStorageDir(ctx);
  const uri = storageUri(ctx);
  const json = JSON.stringify(prompts, null, 2);
  await vscode.workspace.fs.writeFile(uri, Buffer.from(json, "utf8"));
}

export async function resetToDefaults(
  ctx: vscode.ExtensionContext,
): Promise<QuickPrompt[]> {
  const defaults = [...DEFAULT_QUICK_PROMPTS];
  await saveQuickPrompts(ctx, defaults);
  return defaults;
}

// ── Lookup ────────────────────────────────────────────────────────────────────

export async function getPromptByName(
  ctx: vscode.ExtensionContext,
  name: string,
): Promise<QuickPrompt | undefined> {
  const prompts = await loadQuickPrompts(ctx);
  return prompts.find((p) => p.name === name);
}

// ── Import / Export ───────────────────────────────────────────────────────────

export interface ImportResult {
  merged: QuickPrompt[];
  added: string[];
  overwritten: string[];
}

export async function importQuickPrompts(
  ctx: vscode.ExtensionContext,
): Promise<ImportResult | null> {
  const uris = await vscode.window.showOpenDialog({
    canSelectMany: false,
    filters: { "JSON files": ["json"] },
    openLabel: "Import Quick Prompts",
  });
  if (!uris || uris.length === 0) return null;

  const raw = await vscode.workspace.fs.readFile(uris[0]);
  const incoming = JSON.parse(Buffer.from(raw).toString("utf8"));
  if (!Array.isArray(incoming)) {
    throw new Error("Invalid format: expected a JSON array of prompts.");
  }

  // Validate each entry
  for (const p of incoming) {
    if (!p.name || typeof p.name !== "string") {
      throw new Error(`Invalid prompt: missing or non-string "name" field.`);
    }
    if (!p.prompt || typeof p.prompt !== "string") {
      throw new Error(
        `Invalid prompt "${p.name}": missing or non-string "prompt" field.`,
      );
    }
  }

  // Check for duplicate names within import file
  const importNames = incoming.map((p: QuickPrompt) => p.name);
  const dupes = importNames.filter(
    (n: string, i: number) => importNames.indexOf(n) !== i,
  );
  if (dupes.length > 0) {
    throw new Error(`Duplicate names in import file: ${dupes.join(", ")}`);
  }

  const current = await loadQuickPrompts(ctx);
  const currentByName = new Map(current.map((p) => [p.name, p]));

  const conflicts = incoming
    .filter((p: QuickPrompt) => currentByName.has(p.name))
    .map((p: QuickPrompt) => p.name);
  const added = incoming
    .filter((p: QuickPrompt) => !currentByName.has(p.name))
    .map((p: QuickPrompt) => p.name);

  if (conflicts.length > 0) {
    const msg = `The following prompts will be overwritten: ${conflicts.join(", ")}. Continue?`;
    if (!(await confirmModal(msg, "Overwrite"))) return null;
  }

  // Merge: overwrite matching, keep non-matching local, add new
  const incomingByName = new Map(incoming.map((p: QuickPrompt) => [p.name, p]));
  const merged: QuickPrompt[] = current.map((p) => {
    const imp = incomingByName.get(p.name);
    if (imp) {
      incomingByName.delete(p.name);
      return normalizePrompt(imp);
    }
    return p;
  });
  // Append remaining new imports
  for (const p of incomingByName.values()) {
    merged.push(normalizePrompt(p));
  }

  await saveQuickPrompts(ctx, merged);
  return { merged, added, overwritten: conflicts };
}

export async function exportQuickPrompts(
  ctx: vscode.ExtensionContext,
): Promise<string | null> {
  const prompts = await loadQuickPrompts(ctx);

  const uri = await vscode.window.showSaveDialog({
    defaultUri: vscode.Uri.file("quick-prompts.json"),
    filters: { "JSON files": ["json"] },
    saveLabel: "Export Quick Prompts",
  });
  if (!uri) return null;

  const json = JSON.stringify(prompts, null, 2);
  await vscode.workspace.fs.writeFile(uri, Buffer.from(json, "utf8"));
  return uri.fsPath;
}

// ── Template variable resolver ────────────────────────────────────────────────

export function resolveTemplateVars(
  template: string,
  vars: Record<string, string>,
): string {
  return template.replace(
    /\{\{(\w+)\}\}/g,
    (match, key: string) => vars[key] ?? match,
  );
}

// ── Internal helpers ──────────────────────────────────────────────────────────

function normalizePrompt(raw: Partial<QuickPrompt>): QuickPrompt {
  return {
    name: raw.name ?? "Untitled",
    prompt: raw.prompt ?? "",
    systemPrompt: raw.systemPrompt ?? "",
    icon: raw.icon ?? "sparkle",
    scope: raw.scope === "selection" ? "selection" : "document",
    ...(raw.enabled === false ? { enabled: false } : {}),
  };
}

// ── Legacy compatibility (will be removed) ────────────────────────────────────

export type { QuickPrompt as CustomPrompt };
