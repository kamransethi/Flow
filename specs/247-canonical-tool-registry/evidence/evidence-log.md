# Evidence log — spec 247 canonical-tool-registry

Branch `spec-247-canonical-tool-registry`, base `origin/develop` `6dba19934d942a8371019d110f2c9eacd494045a`.

## Checkpoints

- Registry added (`src/shared/toolRegistry*.ts`), LM generator rewritten, package.json languageModelTools regenerated (23 tools).
- CLI help/program generated from registry; MCP rewritten (23 tools); `src/cli/mcpTolaria.ts` removed. <!-- lint-docs-ignore -->
- Moved CLI-safe helpers to `src/shared/` and `src/core/graph/`; service re-exports; diagram seam/child-process allowlist updated.
- Docs generator added; docs listing regenerated; CLI guide rewritten; README/CHANGELOG/ADRs updated; skills regenerated.
- Factory AI path verified: https://docs.factory.ai/cli/configuration/mcp (`~/.factory/mcp.json`).
- Devin Desktop path verified: https://docs.devin.ai/desktop/devin-local/customizations and https://docs.devin.ai/cli/extensibility/mcp/configuration (`~/.config/devin/mcp_config.json`, Windows `%APPDATA%\devin\mcp_config.json`). <!-- lint-docs-ignore -->

## Command results

(Filled at the end: targeted Jest, lint:all, flow-review, gate, docs:build.)
