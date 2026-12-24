import { FEATURE_ACTIVATORS } from "../extension";

// Activation order is load-bearing (e.g. the logger must exist before any
// feature logs); this pins the order extension.ts ran before activators.
const EXPECTED_ORDER = [
  "logging",
  "flowTheme",
  "ai-context",
  "plugins",
  "updates",
  "editors",
  "agent-review",
  "workspace-events",
  "active-editor-context",
  "flow-commands",
  "link-guardians",
  "knowledge-graph",
  "wikilinks",
  "link-health",
  "semantic-index",
  "flow-status-bar",
  "spellcheck-status-bar",
  "word-count",
  "agent-markdown",
  "flow-status",
  "git-sync-command",
  "spellcheck-commands",
  "llm-commands",
  "editor-commands",
  "open-with-system",
  "feature-tour",
  "cli-commands",
  "chat-participant",
  "flow-home",
  "doctor",
];

describe("extension activator order", () => {
  it("lists the activators in the original activation order", () => {
    expect(FEATURE_ACTIVATORS.map((a) => a.id)).toEqual(EXPECTED_ORDER);
  });

  it("gives every activator a unique id", () => {
    const ids = FEATURE_ACTIVATORS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
