/**
 * Pure Quick prompts model, shared by the Settings page (webview) and the
 * host handler: ordering, validation and dirty tracking live here so both
 * sides agree on what a valid prompt list is. No imports from other layers.
 */

export type QuickPromptScope = "document" | "selection";

export interface QuickPrompt {
  name: string;
  prompt: string;
  systemPrompt: string;
  icon: string;
  scope: QuickPromptScope;
  /** Absent means enabled; only a disabled prompt stores `false`. */
  enabled?: boolean;
}

/**
 * Names of the prompts the extension seeds. Kept next to the model because the
 * webview cannot import the host module that owns the defaults; a Jest test
 * keeps the two lists in step.
 */
export const BUILT_IN_PROMPT_NAMES: readonly string[] = [
  "Summarize",
  "Clarify",
  "Table-ize",
  "Rephrase",
  "Shorten",
  "More Formal",
  "More Casual",
  "Bulletize",
];

export const PROMPT_NAME_MAX_LENGTH = 60;

export const PROMPT_PLACEHOLDERS: readonly string[] = [
  "{{document}}",
  "{{title}}",
];

export type MoveDirection = "up" | "down";

export type ScopeFilter = "all" | QuickPromptScope;

export interface PromptErrors {
  name?: string;
  prompt?: string;
}

export function isBuiltInPrompt(prompt: Pick<QuickPrompt, "name">): boolean {
  return BUILT_IN_PROMPT_NAMES.includes(prompt.name);
}

export function isPromptEnabled(prompt: Pick<QuickPrompt, "enabled">): boolean {
  return prompt.enabled !== false;
}

function nameKey(name: string): string {
  return name.trim().toLowerCase();
}

export function validatePromptDraft(
  draft: Pick<QuickPrompt, "name" | "prompt">,
  otherNames: readonly string[],
): PromptErrors {
  const errors: PromptErrors = {};
  const name = draft.name.trim();
  if (name === "") {
    errors.name = "Enter a name for this prompt.";
  } else if (name.length > PROMPT_NAME_MAX_LENGTH) {
    errors.name = `Use ${PROMPT_NAME_MAX_LENGTH} characters or fewer.`;
  } else if (otherNames.some((n) => nameKey(n) === nameKey(name))) {
    errors.name = `A prompt named "${name}" already exists. Choose a different name.`;
  }
  if (draft.prompt.trim() === "") {
    errors.prompt = "Enter the instruction to send to the AI.";
  }
  return errors;
}

export function hasPromptErrors(errors: PromptErrors): boolean {
  return errors.name !== undefined || errors.prompt !== undefined;
}

/** Host-side guard: returns a reason the list cannot be stored, or null. */
export function validatePromptList(
  list: readonly QuickPrompt[],
): string | null {
  const seen = new Set<string>();
  for (const p of list) {
    if (typeof p?.name !== "string" || p.name.trim() === "") {
      return "Every prompt needs a name.";
    }
    if (typeof p.prompt !== "string" || p.prompt.trim() === "") {
      return `The prompt "${p.name}" has no instruction.`;
    }
    const key = nameKey(p.name);
    if (seen.has(key)) return `Two prompts are named "${p.name}".`;
    seen.add(key);
  }
  return null;
}

export function isPromptDirty(
  draft: QuickPrompt,
  initial: QuickPrompt,
): boolean {
  return (
    draft.name !== initial.name ||
    draft.prompt !== initial.prompt ||
    draft.systemPrompt !== initial.systemPrompt ||
    draft.icon !== initial.icon ||
    draft.scope !== initial.scope
  );
}

export function filterPrompts(
  list: readonly QuickPrompt[],
  query: string,
  scope: ScopeFilter = "all",
): QuickPrompt[] {
  const q = query.trim().toLowerCase();
  return list.filter((p) => {
    if (scope !== "all" && p.scope !== scope) return false;
    if (q === "") return true;
    return (
      p.name.toLowerCase().includes(q) || p.prompt.toLowerCase().includes(q)
    );
  });
}

/**
 * Index of the prompt `name` should swap with, among the prompts that are
 * visible (filtered), or -1 when it is already first or last of them.
 */
function swapTarget(
  list: readonly QuickPrompt[],
  name: string,
  direction: MoveDirection,
  visibleNames: ReadonlySet<string> | undefined,
): number {
  const from = list.findIndex((p) => p.name === name);
  if (from < 0) return -1;
  const step = direction === "up" ? -1 : 1;
  for (let i = from + step; i >= 0 && i < list.length; i += step) {
    if (!visibleNames || visibleNames.has(list[i].name)) return i;
  }
  return -1;
}

export function canMovePrompt(
  list: readonly QuickPrompt[],
  name: string,
  direction: MoveDirection,
  visibleNames?: ReadonlySet<string>,
): boolean {
  return swapTarget(list, name, direction, visibleNames) >= 0;
}

export function movePrompt(
  list: readonly QuickPrompt[],
  name: string,
  direction: MoveDirection,
  visibleNames?: ReadonlySet<string>,
): QuickPrompt[] {
  const to = swapTarget(list, name, direction, visibleNames);
  if (to < 0) return [...list];
  const from = list.findIndex((p) => p.name === name);
  const next = [...list];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export function setPromptEnabled(
  list: readonly QuickPrompt[],
  name: string,
  enabled: boolean,
): QuickPrompt[] {
  return list.map((p) => {
    if (p.name !== name) return p;
    const next: QuickPrompt = { ...p };
    delete next.enabled;
    return enabled ? next : { ...next, enabled: false };
  });
}

export function replacePrompt(
  list: readonly QuickPrompt[],
  originalName: string,
  next: QuickPrompt,
): QuickPrompt[] {
  return list.map((p) => (p.name === originalName ? next : p));
}

export function removePrompt(
  list: readonly QuickPrompt[],
  name: string,
): QuickPrompt[] {
  return list.filter((p) => p.name !== name);
}

export function uniqueCopyName(
  name: string,
  existing: readonly string[],
): string {
  const taken = new Set(existing.map(nameKey));
  const base = `${name} copy`;
  if (!taken.has(nameKey(base))) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base} ${n}`;
    if (!taken.has(nameKey(candidate))) return candidate;
  }
}

/** Inserts a copy right after the original. */
export function duplicatePrompt(
  list: readonly QuickPrompt[],
  name: string,
): { list: QuickPrompt[]; copyName: string } | null {
  const index = list.findIndex((p) => p.name === name);
  if (index < 0) return null;
  const copyName = uniqueCopyName(
    name,
    list.map((p) => p.name),
  );
  const copy: QuickPrompt = { ...list[index], name: copyName };
  delete copy.enabled;
  const next = [...list];
  next.splice(index + 1, 0, copy);
  return { list: next, copyName };
}

export const EMPTY_QUICK_PROMPT: QuickPrompt = {
  name: "",
  prompt: "",
  systemPrompt: "",
  icon: "sparkle",
  scope: "document",
};
