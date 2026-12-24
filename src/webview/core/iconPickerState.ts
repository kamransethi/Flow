/**
 * Webview cache of the icon picker's persisted state (spec 121 C5): the
 * recents and the remembered view (tab + Phosphor weight) per caller
 * context.
 *
 * The host owns the state (globalState, services/iconPickerState.ts). This
 * module asks for it once (GET_ICON_PICKER_STATE), records each pick
 * (RECORD_ICON_PICK, applied locally right away so the next picker opening
 * reflects it without a round trip — which is also why it works in the
 * Playwright harness, where no host replies) and adopts every
 * ICON_PICKER_STATE reply. Listens on `window` itself so it works in any
 * webview that hosts the picker, without wiring into messageHandler.ts.
 */

import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import {
  addIconRecent,
  sanitizeIconPickerState,
  setIconPickerView,
  type IconPickerState,
  type IconPickerView,
} from "../../shared/iconPickerState";
import { parseIconId, type IconPickerContext } from "../../shared/iconRef";

type StateListener = (state: Readonly<IconPickerState>) => void;

let state: IconPickerState = { ids: [], views: {} };
let requested = false;
let listening = false;
const listeners = new Set<StateListener>();

function publish(next: IconPickerState): void {
  state = next;
  for (const listener of listeners) listener(state);
}

function handleHostMessage(event: MessageEvent): void {
  const data: unknown = event.data;
  if (typeof data !== "object" || data === null) return;
  if ((data as { type?: unknown }).type !== MessageType.ICON_PICKER_STATE) {
    return;
  }
  publish(sanitizeIconPickerState(data));
}

function ensureListening(): void {
  if (listening) return;
  window.addEventListener("message", handleHostMessage);
  listening = true;
}

/** Current cached recents, newest first. */
export function getIconRecents(): readonly string[] {
  return state.ids;
}

/** The remembered view for a caller context, or null. */
export function getIconPickerView(
  context: IconPickerContext,
): IconPickerView | null {
  return state.views[context] ?? null;
}

/** Asks the host for the stored state the first time it's called. */
export function ensureIconPickerStateRequested(): void {
  ensureListening();
  if (requested) return;
  requested = true;
  postTypedMessage(MessageType.GET_ICON_PICKER_STATE, {});
}

/**
 * Records a pick: `id` joins the recents and, unless `view` is null,
 * becomes `context`'s remembered view. Ignored if `id` is not a valid id.
 */
export function recordIconPick(
  id: string,
  context: IconPickerContext,
  view: IconPickerView | null,
): void {
  if (!parseIconId(id)) return;
  ensureListening();
  publish({
    ids: addIconRecent(state.ids, id),
    views: view ? setIconPickerView(state.views, context, view) : state.views,
  });
  postTypedMessage(MessageType.RECORD_ICON_PICK, { id, context, view });
}

/** Subscribes to state changes; returns the unsubscribe function. */
export function subscribeIconPickerState(listener: StateListener): () => void {
  ensureListening();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Test seam: forget the cache, the request flag and all subscribers. */
export function resetIconPickerStateForTests(): void {
  state = { ids: [], views: {} };
  requested = false;
  listeners.clear();
}
