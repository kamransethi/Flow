/**
 * Maps the host's Quick prompts replies to the wording shown inline on the
 * page. Pure, so the copy and the message-shape handling are testable without
 * rendering.
 */

import { MessageType } from "../../../../shared/messageTypes";
import type { QuickPromptsAction } from "../../../../shared/messageTypes";

export interface OperationStatus {
  kind: "success" | "error";
  action: QuickPromptsAction;
  /** Success sentence, or for an error what happened. */
  text: string;
  /** Errors only: why it happened, as reported by the host. */
  reason?: string;
  /** Errors only: what the user can do next. */
  hint?: string;
}

const SUCCESS_TEXT: Record<QuickPromptsAction, string> = {
  load: "Prompts loaded",
  save: "Saved",
  delete: "Prompt deleted",
  reset: "Prompts reset to defaults",
  import: "Prompts imported",
  export: "Prompts exported",
};

const ERROR_TEXT: Record<QuickPromptsAction, string> = {
  load: "Couldn't load prompts",
  save: "Couldn't save prompts",
  delete: "Couldn't delete the prompt",
  reset: "Couldn't reset prompts",
  import: "Couldn't import prompts",
  export: "Couldn't export prompts",
};

const ERROR_HINT: Record<QuickPromptsAction, string> = {
  load: "Try loading the prompts again.",
  save: "Your changes are still here. Try saving again.",
  delete: "The prompt is still in the list. Try deleting it again.",
  reset: "Your prompts were not changed. Try resetting again.",
  import: "Choose a JSON file exported from Quick prompts.",
  export: "Check that you can write to that folder, then export again.",
};

function baseName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

function importText(added: number, overwritten: number): string {
  const parts: string[] = [];
  if (added > 0) parts.push(`${added} added`);
  if (overwritten > 0) parts.push(`${overwritten} replaced`);
  return parts.length > 0
    ? `Prompts imported: ${parts.join(", ")}`
    : SUCCESS_TEXT.import;
}

export function failureStatus(
  action: QuickPromptsAction,
  reason?: string,
): OperationStatus {
  return {
    kind: "error",
    action,
    text: ERROR_TEXT[action],
    reason,
    hint: ERROR_HINT[action],
  };
}

/** Maps a host reply to the inline status; null means "show nothing". */
export function statusFromMessage(msg: unknown): OperationStatus | null {
  if (typeof msg !== "object" || msg === null) return null;
  const m = msg as {
    type?: unknown;
    action?: QuickPromptsAction;
    ok?: boolean;
    error?: string;
    path?: string | null;
    added?: number;
    overwritten?: number;
  };
  let action: QuickPromptsAction;
  if (m.type === MessageType.QUICK_PROMPTS_RESULT && m.action) {
    action = m.action;
  } else if (m.type === MessageType.QUICK_PROMPTS_EXPORT_RESULT) {
    action = "export";
    // ok:false with no error is the user dismissing the save dialog.
    if (!m.ok && !m.error) return null;
  } else {
    return null;
  }
  if (m.ok) {
    let text = SUCCESS_TEXT[action];
    if (action === "import") {
      text = importText(m.added ?? 0, m.overwritten ?? 0);
    } else if (action === "export" && m.path) {
      text = `Prompts exported to ${baseName(m.path)}`;
    }
    return { kind: "success", action, text };
  }
  return failureStatus(action, m.error);
}
