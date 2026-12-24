import {
  AGENT_ACTIVITY_WINDOW_MS,
  noteAgentHandoff,
  noteAgentWrite,
  resetAgentActivity,
  wasAgentRecentlyActive,
} from "../../services/agentActivity";

beforeEach(resetAgentActivity);

describe("agent activity (spec 153 B1)", () => {
  it("is false with no hand-off or write", () => {
    expect(wasAgentRecentlyActive("/w/a.md")).toBe(false);
  });

  it("a hand-off naming a file covers only that file", () => {
    noteAgentHandoff(["/w/a.md"], 1000);
    expect(wasAgentRecentlyActive("/w/a.md", 2000)).toBe(true);
    expect(wasAgentRecentlyActive("/w/b.md", 2000)).toBe(false);
  });

  it("a hand-off with no files is not recorded", () => {
    noteAgentHandoff(undefined, 1000);
    expect(wasAgentRecentlyActive("/w/b.md", 2000)).toBe(false);
  });

  it("a write tool marks its file", () => {
    noteAgentWrite("/w/c.md", 1000);
    expect(wasAgentRecentlyActive("/w/c.md", 1500)).toBe(true);
  });

  it("expires after the window", () => {
    noteAgentHandoff(["/w/a.md"], 1000);
    expect(
      wasAgentRecentlyActive("/w/a.md", 1000 + AGENT_ACTIVITY_WINDOW_MS + 1),
    ).toBe(false);
  });
});
