// One file of overrides for every upstream module that talks to the network. The build plugin wraps each target
// module: its exports stay (types, pure helpers), the functions named here are replaced.
import * as React from "react";

const refused = (what: string) => (): never => {
  throw new Error(`${what} is not available in the airgapped canvas.`);
};
const refusedAsync = (what: string) => (): Promise<never> =>
  Promise.reject(
    new Error(`${what} is not available in the airgapped canvas.`),
  );
const nothing = (): undefined => undefined;

/** services/usage/usage.ts: no beacons, no install id. */
export const usage = {
  startUsage: nothing,
  track: nothing,
  trackOnce: nothing,
  flushUsage: nothing,
  setUsageSwitch: nothing,
  usageAllowed: () => false,
  usageSwitchOn: () => false,
};
/** services/feedback/feedbackClient.ts */
export const feedbackClient = { sendFeedback: refusedAsync("Feedback") };
/** services/feedback/feedbackSession.ts: prompts never come due. */
export const feedbackSession = { startFeedbackSession: nothing };
/** services/share/shareClient.ts and turnstile.ts */
export const shareClient = {
  createShareLink: refusedAsync("Sharing"),
  loadSharedDocument: refusedAsync("Sharing"),
  deleteShare: refusedAsync("Sharing"),
};
export const turnstile = { getTurnstileToken: refusedAsync("Sharing") };
/** services/ai/provider.ts and providerWire.ts */
export const aiProvider = {
  createProvider: refused("AI"),
  listModels: refusedAsync("AI"),
};
export const aiWire = {
  send: refusedAsync("AI"),
  probe: () => Promise.resolve(false),
};
/** opencanvas/presentation/v2/homeStars.ts: no api.github.com. */
export const homeStars = { useGitHubStars: (): null => null };
/** V2Feedback.tsx and V2ProWaitlist.tsx draw nothing. */
export const emptyComponent = (): null => null;
/** V2Workspace.tsx: the Share button is dropped. */
export const withoutShare =
  (Original: React.ComponentType<Record<string, unknown>>) =>
  (props: Record<string, unknown>) =>
    React.createElement(Original, { ...props, canShare: false });
