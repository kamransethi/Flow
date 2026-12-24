/**
 * connectionState.ts — pure state model for Settings connection checks.
 * Keeping the rules here makes every state testable without React.
 */

export type InlineStatusTone =
  "success" | "error" | "warning" | "info" | "neutral";

export type ConnectionState =
  | "empty"
  | "unsaved"
  | "testing"
  | "connected"
  | "failed"
  | "saved-untested"
  | "stale";

export interface ConnectionTestResult {
  ok: boolean;
  user?: string;
  error?: string;
}

export interface ConnectionInputs {
  /** A token is stored. */
  isSet: boolean;
  /** The token field holds a non-blank draft. */
  hasDraft: boolean;
  testing: boolean;
  /** The base URL changed after the last test result. */
  urlStale: boolean;
  testResult?: ConnectionTestResult;
  /** The host rejected the last credential write. */
  writeError?: string;
}

export function deriveConnectionState(i: ConnectionInputs): ConnectionState {
  if (i.testing) return "testing";
  if (i.writeError) return "failed";
  if (i.hasDraft) {
    return i.testResult && !i.testResult.ok ? "failed" : "unsaved";
  }
  if (!i.isSet) return "empty";
  if (i.urlStale) return "stale";
  if (!i.testResult) return "saved-untested";
  return i.testResult.ok ? "connected" : "failed";
}

export interface ConnectionContext {
  /** The base URL is present and valid. */
  canTest: boolean;
  hasDraft: boolean;
  /** Defaults from the state: connected, saved-untested and stale imply a stored token. */
  isSet?: boolean;
  /** The user chose Replace on a stored token, so the field is editable. */
  replacing?: boolean;
  user?: string;
  error?: string;
  host?: string;
}

export interface ConnectionPresentation {
  status: { tone: InlineStatusTone; text: string };
  primaryLabel: string;
  showPrimary: boolean;
  primaryEnabled: boolean;
  /** Why the primary or the Test button is disabled; shown under the row. */
  disabledHint?: string;
  showTest: boolean;
  testEnabled: boolean;
  testLabel: string;
  showRemove: boolean;
  showDiscard: boolean;
  showSaveAnyway: boolean;
  /** The token field shows "stored" with a Replace button instead of an input. */
  showStoredToken: boolean;
  tokenReadOnly: boolean;
}

const STORED_STATES: readonly ConnectionState[] = [
  "connected",
  "saved-untested",
  "stale",
];

export function describeConnection(
  state: ConnectionState,
  ctx: ConnectionContext,
): ConnectionPresentation {
  const isSet = ctx.isSet ?? STORED_STATES.includes(state);
  const testing = state === "testing";
  const editing =
    state === "empty" ||
    state === "unsaved" ||
    state === "failed" ||
    (!!ctx.replacing && !testing);
  const showPrimary = editing || testing;
  const primaryEnabled = editing && ctx.hasDraft && ctx.canTest;

  let disabledHint: string | undefined;
  if (showPrimary && !primaryEnabled && !testing) {
    if (!ctx.hasDraft && !ctx.canTest) disabledHint = "Enter URL and token";
    else if (!ctx.canTest) disabledHint = "Enter a valid base URL";
    else disabledHint = "Enter a token";
  } else if (!showPrimary && !testing && !ctx.canTest) {
    disabledHint = "Enter a valid base URL to test";
  }

  const hasCredential = ctx.hasDraft || isSet;
  const showTest = !testing;
  const testEnabled = showTest && ctx.canTest && hasCredential;

  return {
    status: statusFor(state, ctx),
    primaryLabel: testing ? "Testing…" : "Save & test",
    showPrimary,
    primaryEnabled,
    disabledHint,
    showTest,
    testEnabled,
    testLabel: STORED_STATES.includes(state) ? "Test again" : "Test",
    showRemove: isSet && !testing,
    showDiscard:
      !testing &&
      (!!ctx.replacing ||
        (ctx.hasDraft && (state === "unsaved" || state === "failed"))),
    showSaveAnyway: state === "failed" && ctx.hasDraft && ctx.canTest,
    showStoredToken: isSet && !ctx.hasDraft && !ctx.replacing,
    tokenReadOnly: testing,
  };
}

function statusFor(
  state: ConnectionState,
  ctx: ConnectionContext,
): { tone: InlineStatusTone; text: string } {
  switch (state) {
    case "empty":
      return { tone: "neutral", text: "Not connected" };
    case "unsaved":
      return { tone: "warning", text: "Unsaved changes" };
    case "testing":
      return {
        tone: "info",
        text: ctx.host ? `Checking ${ctx.host}…` : "Checking connection…",
      };
    case "connected":
      return {
        tone: "success",
        text: ctx.user ? `Connected as ${ctx.user}` : "Connected",
      };
    case "failed":
      return { tone: "error", text: ctx.error ?? "Connection failed" };
    case "saved-untested":
      return { tone: "neutral", text: "Saved, not verified" };
    case "stale":
      return { tone: "warning", text: "URL changed. Test again." };
  }
}

/** The last endpoint check the host reported (SETTINGS_OLLAMA_STATUS). */
export interface EndpointCheck {
  checking?: boolean;
  available?: boolean;
  /** Endpoint the check ran against. */
  endpoint?: string;
  error?: string;
}

export interface EndpointCheckPresentation {
  state: ConnectionState;
  status: { tone: InlineStatusTone; text: string };
  testLabel: string;
  testEnabled: boolean;
}

function hostOf(url: string): string | undefined {
  try {
    return new URL(url).host || undefined;
  } catch {
    return undefined;
  }
}

/**
 * State of a credential-less endpoint (the Ollama-compatible server, spec
 * 129) through the same model as a credential row: the endpoint counts as
 * "stored", a check is the test, and a URL edited after the check is stale.
 */
export function describeEndpointCheck(
  check: EndpointCheck | undefined,
  endpoint: string,
  canTest: boolean,
): EndpointCheckPresentation {
  const isSet = endpoint.trim() !== "";
  const testing = !!check?.checking;
  const testResult =
    !testing && check?.available !== undefined
      ? { ok: check.available, error: check.error }
      : undefined;
  const state = deriveConnectionState({
    isSet,
    hasDraft: false,
    testing,
    urlStale:
      !!testResult &&
      check?.endpoint !== undefined &&
      check.endpoint !== endpoint,
    testResult,
  });
  const view = describeConnection(state, {
    canTest,
    hasDraft: false,
    isSet,
    error: testResult?.error,
    host: hostOf(endpoint),
  });
  return {
    state,
    status: view.status,
    testLabel: testing
      ? "Testing\u2026"
      : state === "connected"
        ? "Test again"
        : "Test connection",
    testEnabled: canTest && !testing,
  };
}

/**
 * Validate any http(s) URL setting (base URLs, the Ollama endpoint). Returns
 * an inline error naming `example`, or undefined when valid or blank.
 */
export function validateHttpUrl(
  value: string,
  example: string,
): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const message = `Enter a full http(s) URL, for example ${example}`;
  try {
    const url = new URL(trimmed);
    if (
      (url.protocol !== "http:" && url.protocol !== "https:") ||
      !url.hostname
    ) {
      return message;
    }
    return undefined;
  } catch {
    return message;
  }
}
