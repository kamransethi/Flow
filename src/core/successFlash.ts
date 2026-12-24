/**
 * @file successFlash.ts — state behind the transient green "done" status item
 * (ADR 0017, DESIGN.md § 8.1). Plain data and a timer, no `vscode`, so any
 * layer may publish; `features/flowStatusBar.ts` renders it.
 */

/** How long a flash stays visible. */
export const SUCCESS_FLASH_MS = 5000;

/** Internal command that reveals the shared "Flow" Output channel. */
export const SHOW_LOG_COMMAND = "flow.flow.showLog";

export interface SuccessFlash {
  /** Increments per flash, so a renderer can tell a replacement from a repeat. */
  id: number;
  message: string;
  /** Command run when the item is clicked. */
  command: string;
}

type Listener = (flash: SuccessFlash | undefined) => void;

let current: SuccessFlash | undefined;
let nextId = 1;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<Listener>();

function emit(): void {
  for (const listener of [...listeners]) listener(current);
}

/** Show `message`, replacing any active flash and restarting the timer. */
export function publishSuccessFlash(
  message: string,
  command: string = SHOW_LOG_COMMAND,
): void {
  if (timer) clearTimeout(timer);
  current = { id: nextId++, message, command };
  timer = setTimeout(clearSuccessFlash, SUCCESS_FLASH_MS);
  emit();
}

export function clearSuccessFlash(): void {
  if (timer) clearTimeout(timer);
  timer = undefined;
  if (!current) return;
  current = undefined;
  emit();
}

export function getSuccessFlash(): SuccessFlash | undefined {
  return current;
}

export function onSuccessFlashChange(listener: Listener): {
  dispose(): void;
} {
  listeners.add(listener);
  return { dispose: () => listeners.delete(listener) };
}

/** Test-only: no flash, no timer, no listeners. */
export function resetSuccessFlashForTests(): void {
  if (timer) clearTimeout(timer);
  timer = undefined;
  current = undefined;
  listeners.clear();
}
