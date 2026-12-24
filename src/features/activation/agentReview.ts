import type { FeatureActivator } from "../../core/featureActivator";
import { registerAgentReview } from "../agentReviewCommands";

export const agentReviewActivator: FeatureActivator = {
  id: "agent-review",
  activate: ({ extensionContext }) => {
    // Agent edit review (spec 142, ADR 0016): the snapshot documents behind
    // "Open diff" and the "Revert agent change" command. Needs only the
    // editors (they hold the snapshots), so it follows them.
    registerAgentReview(extensionContext);
  },
};
