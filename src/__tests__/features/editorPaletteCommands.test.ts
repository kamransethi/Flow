/** @jest-environment node */
import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import {
  EDITOR_COMMAND_META,
  type EditorCommandMeta,
} from "../../shared/editorCommandMeta";
import { MessageType } from "../../shared/messageTypes";
import {
  EDITOR_PALETTE_COMMAND_PREFIX,
  registerEditorPaletteCommands,
} from "../../features/editorPaletteCommands";
import { setActiveWebviewPanel } from "../../core/activeWebview";

const ROOT = path.resolve(__dirname, "../../..");
const pkg = JSON.parse(
  fs.readFileSync(path.join(ROOT, "package.json"), "utf8"),
);
const nls: Record<string, string> = JSON.parse(
  fs.readFileSync(path.join(ROOT, "package.nls.json"), "utf8"),
);

const palette: readonly EditorCommandMeta[] = EDITOR_COMMAND_META.filter((m) =>
  m.surfaces.some((s) => s === "palette"),
);
const ids = palette.map((m) => `${EDITOR_PALETTE_COMMAND_PREFIX}${m.id}`);
const generated = (
  pkg.contributes.commands as {
    command: string;
    title: string;
    category?: string;
  }[]
).filter((c) => c.command.startsWith(EDITOR_PALETTE_COMMAND_PREFIX));

describe("generated Command Palette contributions", () => {
  it("is in sync with editorCommandMeta.ts (generate:command-palette --check)", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { execFileSync } = require("child_process");
    expect(() =>
      execFileSync(
        process.execPath,
        [path.join(ROOT, "scripts/generate-command-palette.mjs"), "--check"],
        { stdio: "pipe" },
      ),
    ).not.toThrow();
  });

  it("contributes one command per palette entry, in the Flow category", () => {
    expect(generated.map((c) => c.command)).toEqual(ids);
    for (const c of generated) {
      expect(c.category).toBe("%category.flow%");
    }
  });

  it("has an nls title equal to the registry label", () => {
    for (const m of palette) {
      expect(nls[`command.editor.${m.id}.title`]).toBe(m.label);
    }
    for (const c of generated) {
      const key = c.title.replace(/^%|%$/g, "");
      expect(nls[key]).toBeTruthy();
    }
  });

  it("keeps command ids unique and clear of hand-written commands", () => {
    const all = (pkg.contributes.commands as { command: string }[]).map(
      (c) => c.command,
    );
    expect(new Set(all).size).toBe(all.length);
    const handWritten = all.filter(
      (id) => !id.startsWith(EDITOR_PALETTE_COMMAND_PREFIX),
    );
    expect(handWritten.length).toBeGreaterThan(0);
    for (const id of ids) expect(handWritten).not.toContain(id);
  });

  it("limits every generated command to the Flow editor in the palette", () => {
    const entries = pkg.contributes.menus.commandPalette as {
      command: string;
      when: string;
    }[];
    for (const m of palette) {
      const when = entries.find(
        (e) => e.command === `${EDITOR_PALETTE_COMMAND_PREFIX}${m.id}`,
      )?.when;
      expect(when?.startsWith("activeCustomEditorId == flow.editor")).toBe(
        true,
      );
    }
  });

  it("adds the AI context key to commands that require a provider (ADR 0016)", () => {
    const entries = pkg.contributes.menus.commandPalette as {
      command: string;
      when: string;
    }[];
    const keyFor = {
      aiText: "flow.aiTextEnabled",
      aiVision: "flow.aiVisionEnabled",
    } as const;
    const base = "activeCustomEditorId == flow.editor";
    for (const m of palette) {
      const when = entries.find(
        (e) => e.command === `${EDITOR_PALETTE_COMMAND_PREFIX}${m.id}`,
      )?.when;
      expect(when).toBe(m.requires ? `${base} && ${keyFor[m.requires]}` : base);
    }
    expect(
      entries.find(
        (e) => e.command === `${EDITOR_PALETTE_COMMAND_PREFIX}selection.askAi`,
      )?.when,
    ).toBe(`${base} && flow.aiTextEnabled`);
  });

  it("keeps the hand-written palette when entries", () => {
    const entries = pkg.contributes.menus.commandPalette as {
      command: string;
      when: string;
    }[];
    const byCommand = Object.fromEntries(
      entries.map((e) => [e.command, e.when]),
    );
    expect(byCommand["flow.fixBrokenLinks"]).toMatch(
      /activeCustomEditorId|editorLangId == markdown/,
    );
    expect(byCommand["flow.plugins.runFileCommand"]).toBe("false");
    expect(byCommand["flow.getSelectedText"]).toBe("false");
  });

  it("adds no keybindings for generated commands", () => {
    const bindings = pkg.contributes.keybindings as { command: string }[];
    expect(
      bindings.filter((b) =>
        b.command.startsWith(EDITOR_PALETTE_COMMAND_PREFIX),
      ),
    ).toEqual([]);
  });
});

describe("registerEditorPaletteCommands", () => {
  afterEach(() => {
    setActiveWebviewPanel(undefined);
    jest.restoreAllMocks();
  });

  function register() {
    const handlers = new Map<string, () => void>();
    jest.spyOn(vscode.commands, "registerCommand").mockImplementation(((
      id: string,
      fn: () => void,
    ) => {
      handlers.set(id, fn);
      return { dispose: jest.fn() };
    }) as never);
    const context = { subscriptions: [] } as unknown as vscode.ExtensionContext;
    registerEditorPaletteCommands(context);
    return handlers;
  }

  it("registers a handler for every contributed id", () => {
    expect([...register().keys()]).toEqual(ids);
  });

  it("posts the registry id to the active editor webview", () => {
    const handlers = register();
    const postMessage = jest.fn();
    setActiveWebviewPanel({ webview: { postMessage } } as never);

    handlers.get(`${EDITOR_PALETTE_COMMAND_PREFIX}block.duplicate`)?.();

    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.RUN_EDITOR_COMMAND,
      id: "block.duplicate",
    });
  });

  it("warns instead of failing when no Flow editor is active", () => {
    const handlers = register();
    const warn = jest
      .spyOn(vscode.window, "showWarningMessage")
      .mockResolvedValue(undefined as never);

    handlers.get(`${EDITOR_PALETTE_COMMAND_PREFIX}block.duplicate`)?.();

    expect(warn).toHaveBeenCalled();
  });
});
