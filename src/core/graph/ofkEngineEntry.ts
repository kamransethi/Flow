/**
 * Entry of `dist/side-bundles/ofk-engine.js` (ADR 0020): the OpenFlowKit engine
 * for Node, loaded on demand by `loadOfkEngine` in the extension host and the
 * MCP server. Built by scripts/build-side-bundles.js. Only the symbols named
 * here are used; `ofkEngine.ts` types and wraps them.
 */
export {
  check,
  checkForValidation,
  stableForPicture,
} from "@openflowkit/openflowkit-mcp/dist/cliCommands.js";
export {
  lintDsl,
  grammarSection,
  runAgentOp,
  findAgentOp,
  createFileCapabilities,
  headlessElkLayout,
} from "@openflowkit/openflowkit-mcp/dist/lib/agent.js";
export { exportSvg } from "@openflowkit/openflowkit-mcp/dist/lib/svgBeside.js";
export {
  setDataReader,
  loadGrammar,
} from "@openflowkit/openflowkit-mcp/dist/lib/fileCapabilities.js";
