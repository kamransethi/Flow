/**
 * Asserts commands.ts's diagnostic logging goes through the shared logger
 * (src/core/logger.ts) rather than console.log/console.warn.
 *
 * Follows mcpCommands.test.ts's established precedent of asserting on
 * source text instead of invoking registerFlowCommands()/requireGraph()
 * directly: calling registerFlowCommands() fires real side-effecting
 * auto-configuration routines that read/write the actual OS mcp.json path,
 * which a unit test must never trigger.
 */
import * as fs from "fs";
import * as path from "path";

const commandsSource = fs.readFileSync(
  path.resolve(__dirname, "../../../features/flow/commands.ts"),
  "utf-8",
);

describe("commands.ts logging", () => {
  it("requireGraph() logs through logInfo, not console.log", () => {
    const start = commandsSource.indexOf("function requireGraph()");
    const end = commandsSource.indexOf("\n  }", start);
    const body = commandsSource.slice(start, end);

    expect(body).not.toContain("console.log");
    expect(body).toContain('logInfo("[Flow][Graph]"');
  });

  it("the graph.json watcher reload failure logs through logWarn, not console.warn", () => {
    expect(commandsSource).not.toContain("console.warn");
    const watcherSection = commandsSource.slice(
      commandsSource.indexOf("onDidChange(() => {"),
    );
    expect(watcherSection).toContain("logWarn(");
    expect(watcherSection).toContain('"[Flow][Graph]"');
  });

  it("imports logInfo/logWarn from the shared logger", () => {
    expect(commandsSource).toMatch(
      /import\s*{\s*logInfo,\s*logWarn\s*}\s*from\s*"\.\.\/\.\.\/core\/logger"/,
    );
  });
});
