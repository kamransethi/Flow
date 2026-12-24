/**
 * Ambient declarations for the parts of `@openflowkit/openflowkit-mcp` that
 * `ofkEngineEntry.ts` imports (spec 168, R3). The package ships no types for
 * these internals; this file is the typed surface, and the contract test in
 * `ofkEngine.test.ts` catches an upgrade that changes them.
 */

declare module "@openflowkit/openflowkit-mcp/dist/cliCommands.js" {
  export interface OfkEngineIssue {
    code: string;
    severity: "error" | "warning" | "info";
    line: number;
    col: number;
    message: string;
    hint?: string;
  }
  export interface OfkEnginePage {
    id: string;
    name: string;
  }
  export interface OfkEngineDocument {
    id: string;
    pages: OfkEnginePage[];
  }
  export interface OfkEngineConverted {
    from: string;
    dsl?: string;
    text?: string;
    losses?: { line: number; message: string }[];
  }
  export interface OfkEngineLint {
    ok: boolean;
    family?: string;
    converted?: OfkEngineConverted;
    diagnostics: OfkEngineIssue[];
  }
  export interface OfkEngineChecked {
    lint: OfkEngineLint;
    issues: OfkEngineIssue[];
    document?: OfkEngineDocument;
    views: number;
  }
  export function check(
    source: string,
    name: string,
    layout?: "elk" | "none",
  ): Promise<OfkEngineChecked>;
  export function checkForValidation(
    source: string,
    terminal?: boolean,
  ): Promise<OfkEngineChecked>;
  export function stableForPicture(
    document: OfkEngineDocument,
    source: string,
  ): OfkEngineDocument;
}

declare module "@openflowkit/openflowkit-mcp/dist/lib/agent.js" {
  import type { OfkEngineLint } from "@openflowkit/openflowkit-mcp/dist/cliCommands.js";
  export function lintDsl(source: string): OfkEngineLint;
  export function grammarSection(
    grammar: string,
    family: string,
  ): string | null;
  export function findAgentOp(name: string): unknown;
  export function runAgentOp(
    op: unknown,
    input: unknown,
    context: {
      document: unknown;
      pageId: string;
      capabilities: unknown;
    },
  ): Promise<{ output: unknown }>;
  export function createFileCapabilities(options: {
    grammar: string;
    layout: unknown;
  }): unknown;
  export const headlessElkLayout: unknown;
}

declare module "@openflowkit/openflowkit-mcp/dist/lib/svgBeside.js" {
  import type { OfkEngineDocument } from "@openflowkit/openflowkit-mcp/dist/cliCommands.js";
  export function exportSvg(
    document: OfkEngineDocument,
    pageId: string,
    theme?: "light" | "dark",
  ): Promise<string>;
}

declare module "@openflowkit/openflowkit-mcp/dist/lib/fileCapabilities.js" {
  export function setDataReader(
    reader: (relativePath: string) => Promise<string>,
  ): void;
  export function loadGrammar(): Promise<string>;
}
