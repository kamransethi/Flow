/**
 * Typed adapter over the OpenFlowKit engine side bundle (spec 168, ADR 0020).
 * `loadOfkEngine(bundleDir)` loads `<bundleDir>/ofk-engine.js` with Node's own
 * `require` on first use (as `loadMermaidParser` does for ADR 0020) and points
 * the engine's data reader at `<bundleDir>/ofk-data`. Without the bundle every
 * call answers `unavailable` and nothing throws. vscode-free.
 */

import { createHash } from "crypto";
import * as fs from "fs";
import { createRequire } from "module";
import * as path from "path";
import { LruMap } from "../../shared/lruMap";
import type {
  OfkConversion,
  OfkProblem,
  OfkRenderResult,
} from "../../shared/ofkTypes";
import type {
  OfkEngineChecked,
  OfkEngineDocument,
  OfkEngineIssue,
  OfkEngineLint,
} from "@openflowkit/openflowkit-mcp/dist/cliCommands.js";

export const OFK_ENGINE_BUNDLE = "ofk-engine.js";
export const OFK_DATA_DIR = "ofk-data";
export const OFK_UNAVAILABLE = "OFK checks not available in this build";
const CACHE_SIZE = 64;

export type OfkTheme = "light" | "dark";
export type { OfkProblem, OfkRenderResult, OfkConversion };

export interface OfkCheckResult {
  family: string;
  views: string[];
  problems: OfkProblem[];
  unavailable?: string;
}

/** The laid-out scene of one view, for conversions (R12). */
export interface OfkScene {
  document: OfkEngineDocument;
  pageId: string;
  view: string | null;
}

export interface OfkEngine {
  /** Layout, diagnostics and an SVG of one view. */
  render(
    source: string,
    options?: { view?: string | null; theme?: OfkTheme },
  ): Promise<OfkRenderResult>;
  /** Validation as agents see it: dropped lines are errors, with a hint. */
  check(source: string): Promise<OfkCheckResult>;
  /** Mermaid text to OFK text (R11). */
  convertMermaid(source: string): Promise<OfkConversion>;
  /** The compiled document and page of a view; null when not drawable. */
  scene(source: string, view?: string | null): Promise<OfkScene | null>;
  /** The grammar, or one family's section; null when unavailable. */
  syntax(family?: string): Promise<string | null>;
  /** OFK text to the canvas scene document (spec 174 P4); null when not drawable. */
  compileOfkToDocument(source: string): Promise<OfkEngineDocument | null>;
  /** A scene document back to canonical OFK text plus what text cannot say. */
  serializeDocumentToOfk(
    document: OfkEngineDocument,
  ): Promise<OfkSerialized | null>;
}

export interface OfkSerialized {
  text: string;
  losses: string[];
}

interface EngineModule {
  check(
    source: string,
    name: string,
    layout?: "elk" | "none",
  ): Promise<OfkEngineChecked>;
  checkForValidation(
    source: string,
    terminal?: boolean,
  ): Promise<OfkEngineChecked>;
  stableForPicture(
    document: OfkEngineDocument,
    source: string,
  ): OfkEngineDocument;
  lintDsl(source: string): OfkEngineLint;
  grammarSection(grammar: string, family: string): string | null;
  exportSvg(
    document: OfkEngineDocument,
    pageId: string,
    theme?: OfkTheme,
  ): Promise<string>;
  findAgentOp(name: string): unknown;
  runAgentOp(
    op: unknown,
    input: unknown,
    context: {
      document: OfkEngineDocument;
      pageId: string;
      capabilities: unknown;
    },
  ): Promise<{ output: unknown }>;
  createFileCapabilities(options: {
    grammar: string;
    layout: unknown;
  }): unknown;
  headlessElkLayout: unknown;
  setDataReader(reader: (relativePath: string) => Promise<string>): void;
  loadGrammar(): Promise<string>;
}

function toProblem(issue: OfkEngineIssue): OfkProblem {
  const problem: OfkProblem = {
    line: issue.line,
    col: issue.col,
    severity: issue.severity === "error" ? "error" : "warning",
    code: issue.code,
    message: issue.message,
  };
  if (issue.hint) problem.hint = issue.hint;
  return problem;
}

function problems(issues: OfkEngineIssue[]): OfkProblem[] {
  return issues.filter((i) => i.severity !== "info").map(toProblem);
}

function viewNames(checked: OfkEngineChecked): string[] {
  return checked.views > 0 && checked.document
    ? checked.document.pages.map((p) => p.name)
    : [];
}

function failure(err: unknown): OfkProblem {
  return {
    line: 1,
    col: 1,
    severity: "error",
    code: "E001",
    message: err instanceof Error ? err.message : String(err),
  };
}

function pickPage(
  document: OfkEngineDocument,
  views: string[],
  view: string | null | undefined,
): { pageId: string; view: string | null } {
  const page =
    (view ? document.pages.find((p) => p.name === view) : undefined) ??
    document.pages[0];
  const shown = views.length > 0 ? page.name : null;
  return { pageId: page.id, view: shown };
}

/**
 * An engine backed by `<bundleDir>/ofk-engine.js`, loaded on first use.
 * Results of `render` are cached (LRU of 64, R14) by source, view and theme.
 */
export function loadOfkEngine(bundleDir: string): OfkEngine {
  let loaded: EngineModule | null = null;
  const cache = new LruMap<string, OfkRenderResult>(CACHE_SIZE);

  let loadError = "";
  const unavailableMessage = (): string =>
    loadError ? `${OFK_UNAVAILABLE}: ${loadError}` : OFK_UNAVAILABLE;

  const engine = (): EngineModule | null => {
    if (loaded) return loaded;
    const file = path.join(bundleDir, OFK_ENGINE_BUNDLE);
    if (!fs.existsSync(file)) return null;
    try {
      const mod = createRequire(__filename)(file) as EngineModule;
      const dataDir = path.join(bundleDir, OFK_DATA_DIR);
      mod.setDataReader(async (rel) => {
        const target = path.resolve(dataDir, rel);
        if (path.relative(dataDir, target).startsWith("..")) return "";
        try {
          return await fs.promises.readFile(target, "utf8");
        } catch {
          return "";
        }
      });
      loaded = mod;
      loadError = "";
      return mod;
    } catch (err) {
      loadError = err instanceof Error ? err.message : String(err);
      return null;
    }
  };

  const compile = async (mod: EngineModule, source: string) => {
    const checked = await mod.check(source, "diagram");
    const views = viewNames(checked);
    const document = checked.document
      ? mod.stableForPicture(checked.document, source)
      : null;
    return { checked, views, document };
  };

  return {
    async render(source, options = {}) {
      const theme = options.theme ?? "light";
      const mod = engine();
      if (!mod) {
        return {
          svg: null,
          family: "",
          views: [],
          view: null,
          problems: [],
          unavailable: unavailableMessage(),
        };
      }
      const hash = createHash("sha256").update(source).digest("hex");
      const key = `${hash}\0${options.view ?? ""}\0${theme}`;
      const hit = cache.get(key);
      if (hit) return hit;
      let result: OfkRenderResult;
      try {
        const { checked, views, document } = await compile(mod, source);
        const family = checked.lint.family ?? "";
        const list = problems(checked.issues);
        if (!document || document.pages.length === 0) {
          result = { svg: null, family, views, view: null, problems: list };
        } else {
          const page = pickPage(document, views, options.view);
          const svg = await mod.exportSvg(document, page.pageId, theme);
          result = { svg, family, views, view: page.view, problems: list };
        }
      } catch (err) {
        result = {
          svg: null,
          family: "",
          views: [],
          view: null,
          problems: [failure(err)],
        };
        return result;
      }
      cache.set(key, result);
      return result;
    },

    async check(source) {
      const mod = engine();
      if (!mod) {
        return {
          family: "",
          views: [],
          problems: [],
          unavailable: unavailableMessage(),
        };
      }
      try {
        const checked = await mod.checkForValidation(source);
        return {
          family: checked.lint.family ?? "",
          views: viewNames(checked),
          problems: problems(checked.issues),
        };
      } catch (err) {
        return { family: "", views: [], problems: [failure(err)] };
      }
    },

    async convertMermaid(source) {
      const mod = engine();
      if (!mod) return { ok: false, losses: [], message: unavailableMessage() };
      const lint = mod.lintDsl(source);
      const converted = lint.converted;
      if (!lint.ok || !converted) {
        const errors = lint.diagnostics.filter((d) => d.severity === "error");
        return {
          ok: false,
          losses: [],
          message:
            errors.map((d) => d.message).join("\n") ||
            "Cannot convert this text.",
        };
      }
      return {
        ok: true,
        dsl: converted.dsl ?? converted.text ?? "",
        losses: converted.losses ?? [],
      };
    },

    async scene(source, view) {
      const mod = engine();
      if (!mod) return null;
      try {
        const { views, document } = await compile(mod, source);
        if (!document || document.pages.length === 0) return null;
        const page = pickPage(document, views, view);
        return { document, pageId: page.pageId, view: page.view };
      } catch {
        return null;
      }
    },

    async compileOfkToDocument(source) {
      const mod = engine();
      if (!mod) return null;
      try {
        const checked = await mod.check(source, "diagram");
        const doc = checked.document;
        return doc && doc.pages.length > 0 ? doc : null;
      } catch {
        return null;
      }
    },

    async serializeDocumentToOfk(document) {
      const mod = engine();
      if (!mod || document.pages.length === 0) return null;
      try {
        const op = mod.findAgentOp("get_diagram");
        const { output } = await mod.runAgentOp(
          op,
          {},
          {
            document,
            pageId: document.pages[0].id,
            capabilities: mod.createFileCapabilities({
              grammar: "",
              layout: mod.headlessElkLayout,
            }),
          },
        );
        const out = output as { dsl?: unknown; losses?: unknown };
        if (typeof out.dsl !== "string") return null;
        const losses = Array.isArray(out.losses) ? out.losses.map(String) : [];
        return { text: out.dsl, losses };
      } catch {
        return null;
      }
    },

    async syntax(family) {
      const mod = engine();
      if (!mod) return null;
      try {
        const grammar = await mod.loadGrammar();
        return family ? mod.grammarSection(grammar, family) : grammar;
      } catch {
        return null;
      }
    },
  };
}
