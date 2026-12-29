/**
 * B6 — one EditorCommand registry. Every surface (toolbar, slash menu,
 * context menus, shortcuts) must reference a registered command id, and the
 * duplicated action bodies must live only in the registry.
 */
import * as fs from "fs";
import * as path from "path";
import type { EditorCommandMeta } from "../../shared/editorCommandMeta";

jest.mock("@tiptap/suggestion", () => ({
  Suggestion: jest.fn(() => ({})),
}));

const WEBVIEW = path.resolve(__dirname, "../../webview");

function read(rel: string): string {
  return fs.readFileSync(path.join(WEBVIEW, rel), "utf8");
}

describe("editor command registry", () => {
  it("registers every declared command id once all owners are loaded", async () => {
    const reg = await import("../../webview/core/editorCommands");
    await import("../../webview/features/tableInsert");
    await import("../../webview/features/image/picker");
    await import("../../webview/extensions/CommandRegistry");
    await import("../../webview/core/builtinCommands");
    await import("../../webview/features/emojiPicker");
    await import("../../webview/features/keyboardShortcuts");
    await import("../../webview/features/aiRefineUI");
    await import("../../webview/features/gitSync/gitSyncToolbar");
    await import("../../webview/core/appCommands");
    await import("../../webview/features/aboutDialog");
    await import("../../webview/extensions/blockPropertiesCard");

    for (const id of reg.EDITOR_COMMAND_IDS) {
      expect(reg.getEditorCommand(id)).toBeDefined();
    }
  });

  it("merges metadata into each registered command", async () => {
    const reg = await import("../../webview/core/editorCommands");
    const link = reg.getEditorCommand("link.edit");

    expect(link?.label).toBe("Insert link");
    expect(link?.icon).toBe("link");
    expect(link?.shortcut).toEqual({ mod: true, key: "K" });
    expect(link?.surfaces).toContain("toolbar");
    expect(reg.getEditorCommand("markdown.copy")?.shortcut).toEqual({
      mod: true,
      shift: true,
      key: "C",
    });
  });

  it("derives labels, icons and shortcut text from the metadata", async () => {
    const reg = await import("../../webview/core/editorCommands");

    expect(reg.commandLabel("table.insertDefault")).toBe("Insert table");
    expect(reg.commandIcon("callout.tip")).toBe("lightbulb");
    expect(reg.commandShortcutLabel("markdown.copy", "mac")).toBe("⌘⇧C");
    expect(reg.commandShortcutLabel("markdown.copy", "win")).toBe(
      "Ctrl+Shift+C",
    );
    expect(reg.commandShortcutLabel("markdown.copy", "linux")).toBe(
      "Ctrl+Shift+C",
    );
    expect(reg.commandShortcutLabel("toc.insert")).toBeUndefined();
    expect(reg.formatShortcut({ mod: true, key: "k" }, "mac")).toBe("⌘K");
  });

  it("detects the platform when none is passed", async () => {
    const reg = await import("../../webview/core/editorCommands");

    // jsdom reports an empty navigator.platform, which is not macOS.
    expect(reg.formatShortcut({ mod: true, key: "k" })).toBe("Ctrl+K");
  });

  it("rejects a command with no metadata entry", async () => {
    const reg = await import("../../webview/core/editorCommands");

    expect(() =>
      reg.registerEditorCommand({
        id: "no.such.command" as never,
        run: jest.fn(),
      }),
    ).toThrow(/no entry in src\/shared\/editorCommandMeta/);
    expect(reg.getEditorCommand("no.such.command" as never)).toBeUndefined();
  });

  it("rejects a literal label that differs from the metadata", async () => {
    const reg = await import("../../webview/core/editorCommands");
    const before = reg.getEditorCommand("toc.insert");

    expect(() =>
      reg.registerEditorCommand({
        id: "toc.insert",
        label: "Table of Contents",
        run: jest.fn(),
      }),
    ).toThrow(/differs from its metadata label "Insert table of contents"/);
    expect(reg.getEditorCommand("toc.insert")).toBe(before);
  });

  it("accepts a literal label that equals the metadata", async () => {
    await jest.isolateModulesAsync(async () => {
      const reg = await import("../../webview/core/editorCommands");
      const run = jest.fn();

      reg.registerEditorCommand({
        id: "toc.insert",
        label: "Insert table of contents",
        run,
      });

      expect(reg.getEditorCommand("toc.insert")?.run).toBe(run);
    });
  });

  it("reports an unknown id to the host instead of the console", async () => {
    const reg = await import("../../webview/core/editorCommands");
    const postMessage = jest.fn();
    (window as unknown as { vscode: unknown }).vscode = { postMessage };
    const consoleError = jest.spyOn(console, "error").mockImplementation();

    reg.runEditorCommand("no.such.command" as never, {} as never);

    expect(consoleError).not.toHaveBeenCalled();
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "webviewLog",
        level: "error",
        message: expect.stringContaining("no.such.command"),
      }),
    );
    consoleError.mockRestore();
  });

  it("keeps label literals out of every registration", () => {
    const files = [
      "core/editorCommands.ts",
      "core/builtinCommands.ts",
      "core/blockCommands.ts",
      "extensions/CommandRegistry.ts",
      "features/aiRefineUI.ts",
      "features/keyboardShortcuts.ts",
      "features/emojiPicker.ts",
      "features/tableInsert.ts",
      "features/image/picker.ts",
      "features/gitSync/gitSyncToolbar.ts",
    ];

    for (const file of files) {
      const src = read(file);
      for (const match of src.matchAll(
        /registerEditorCommand\(\{([\s\S]*?)\n\}\);/g,
      )) {
        const head = match[1].split(/\brun:/)[0];
        expect({ file, head: /\blabel:/.test(head) }).toEqual({
          file,
          head: false,
        });
      }
    }
  });

  it("runs a default slash command through the dispatcher that deletes the slash range first", async () => {
    await import("../../webview/core/editorCommands");
    const { runBlockMenuCommand } =
      await import("../../webview/core/blockMenu");
    const calls: string[] = [];
    const chain: Record<string, unknown> = {
      focus: () => chain,
      deleteRange: (r: unknown) => {
        calls.push(`delete:${JSON.stringify(r)}`);
        return chain;
      },
      insertContent: (c: unknown) => {
        calls.push(`insert:${String(c)}`);
        return chain;
      },
      run: () => true,
    };
    const editor = { chain: () => chain };

    runBlockMenuCommand(editor as never, "toc.insert", {
      range: { from: 1, to: 3 },
    });

    expect(calls[0]).toBe('delete:{"from":1,"to":3}');
    expect(calls[1]).toContain("```toc");
    expect(calls[1]).not.toContain("delete");
  });

  it("keeps slash trigger consumption out of startCommandChain", () => {
    const src = read("core/editorCommands.ts");
    const helper = src.slice(
      src.indexOf("export function startCommandChain"),
      src.indexOf(
        "registerEditorCommand({",
        src.indexOf("export function startCommandChain"),
      ),
    );
    expect(helper).not.toContain("deleteRange");
    for (const file of [
      "core/editorCommands.ts",
      "core/builtinCommands.ts",
      "extensions/CommandRegistry.ts",
    ]) {
      expect(read(file)).not.toContain("startCommandChain(editor, args)");
    }
  });

  it("declares every slash-surface command as dispatcher-consumed or self-consuming with args.range", async () => {
    const { EDITOR_COMMAND_META } =
      await import("../../shared/editorCommandMeta");
    const slash = (EDITOR_COMMAND_META as readonly EditorCommandMeta[]).filter(
      (m) => m.surfaces.includes("slash"),
    );
    expect(slash.length).toBeGreaterThan(20);
    expect(
      slash
        .filter((m) => m.slashRange === "self")
        .map((m) => m.id)
        .sort(),
    ).toEqual(["file.link", "image.workspaceSearch", "reviewComment.insert"]);
    for (const meta of slash) {
      if (meta.slashRange === "self") expect(meta.slashRange).toBe("self");
      else expect(meta.slashRange ?? "consume").toBe("consume");
    }

    const sources = new Map<string, string>();
    const walk = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith(".ts")) {
          sources.set(
            path.relative(WEBVIEW, full),
            fs.readFileSync(full, "utf8"),
          );
        }
      }
    };
    walk(WEBVIEW);
    for (const meta of slash.filter((m) => m.slashRange === "self")) {
      const owners = [...sources].filter(([, src]) =>
        src.includes(`id: "${meta.id}"`),
      );
      expect({ id: meta.id, owners: owners.length }).toEqual({
        id: meta.id,
        owners: 1,
      });
      expect(owners[0][1]).toMatch(/\bargs\??\.range\b/);
    }
    const blockMenu = read("core/blockMenu.ts");
    expect(blockMenu).not.toContain("IGNORES_RANGE");
    // Consumption lives in runEditorCommand, the lowest common entry
    // point, so direct callers (spec 251 diagram inserts) get the same
    // contract as the slash dispatcher.
    const editorCommands = read("core/editorCommands.ts");
    expect(editorCommands).toContain('command.slashRange !== "self"');
    expect(editorCommands).toContain("deleteRange(args.range)");
  });

  it("defines the duplicated action bodies only in the registry", () => {
    for (const file of ["BubbleMenuView.ts", "extensions/CommandRegistry.ts"]) {
      const src = read(file);
      expect(src).not.toContain("```toc");
      expect(src).not.toContain("htmlCommentBlock");
      expect(src).not.toContain("```mermaid\\n${MERMAID");
    }
  });

  it("keeps surfaces off direct link, copy-markdown and event calls", () => {
    expect(read("features/keyboardShortcuts.ts")).not.toContain(
      "showLinkDialog",
    );
    expect(read("features/contextMenu.ts")).not.toContain("showLinkDialog");
    expect(read("features/tableContextMenu.ts")).not.toContain(
      "showLinkDialog",
    );
    expect(read("features/contextMenuSections.ts")).not.toContain(
      '"copyAsMarkdown"',
    );
  });

  it("keeps the slash block items free of inline editor chains", () => {
    const src = read("extensions/CommandRegistry.ts");
    const start = src.indexOf("function makeBlockItems");
    const end = src.indexOf("// ── Helper: build a file item");
    const items = src.slice(start, end);

    expect(items).not.toContain(".chain()");
    expect(items).not.toContain("emitExtensionEvent(");
  });

  it("derives the slash block items from the registry instead of listing ids", () => {
    const src = read("extensions/CommandRegistry.ts");

    expect(src).toContain('buildCatalogue("slash", query)');
    expect(src).not.toMatch(/runEditorCommand\(\s*"/);
    expect(src).not.toMatch(/title:\s*"(Heading|Bullet|Code)/);
  });

  it("runs slash headings and callouts through the dispatcher with the same chains as before", async () => {
    await import("../../webview/core/editorCommands");
    await import("../../webview/core/builtinCommands");
    const { runBlockMenuCommand } =
      await import("../../webview/core/blockMenu");
    const calls: string[] = [];
    const chain: Record<string, unknown> = {
      focus: () => chain,
      deleteRange: (r: unknown) => {
        calls.push(`delete:${JSON.stringify(r)}`);
        return chain;
      },
      setHeading: (a: unknown) => {
        calls.push(`heading:${JSON.stringify(a)}`);
        return chain;
      },
      insertContent: (c: unknown) => {
        calls.push(`insert:${String(c)}`);
        return chain;
      },
      run: () => true,
    };
    const editor = { chain: () => chain };
    const range = { from: 1, to: 2 };

    runBlockMenuCommand(editor as never, "heading.set2", { range });
    runBlockMenuCommand(editor as never, "callout.tip", { range });

    expect(calls).toEqual([
      'delete:{"from":1,"to":2}',
      'heading:{"level":2}',
      'delete:{"from":1,"to":2}',
      "insert:> [!TIP]\n> ",
    ]);
  });

  it("keeps the toolbar free of inline editor chains and alert toggles", () => {
    const src = read("BubbleMenuView.ts");

    expect(src).not.toContain("editor.chain()");
    expect(src).not.toContain("toggleAlert");
    expect(src).not.toContain("CellSelection");
  });

  it("builds the toolbar from declared command ids", async () => {
    const reg = await import("../../webview/core/editorCommands");
    const dir = path.join(WEBVIEW, "toolbar");
    const files = fs
      .readdirSync(dir, { recursive: true })
      .map(String)
      .filter((f) => /\.(ts|tsx)$/.test(f));
    const known = new Set<string>(reg.EDITOR_COMMAND_IDS);
    const used = new Set<string>();
    for (const file of files) {
      const src = fs.readFileSync(path.join(dir, file), "utf8");
      for (const m of src.matchAll(/"([a-z][A-Za-z0-9]*\.[A-Za-z0-9.]+)"/g)) {
        if (known.has(m[1])) used.add(m[1]);
      }
    }

    expect(used.size).toBeGreaterThanOrEqual(30);
  });

  it("runs toolbar toggles with the same chains as before", async () => {
    const reg = await import("../../webview/core/editorCommands");
    await import("../../webview/core/builtinCommands");
    const calls: string[] = [];
    const chain: Record<string, unknown> = {
      focus: () => chain,
      toggleBold: () => {
        calls.push("bold");
        return chain;
      },
      toggleHeading: (a: unknown) => {
        calls.push(`h:${JSON.stringify(a)}`);
        return chain;
      },
      toggleAlert: (a: unknown) => {
        calls.push(`alert:${String(a)}`);
        return chain;
      },
      run: () => true,
    };
    const editor = { chain: () => chain };

    reg.runEditorCommand("format.bold", editor as never);
    reg.runEditorCommand("heading.toggle4", editor as never);
    reg.runEditorCommand("alert.toggleCaution", editor as never);

    expect(calls).toEqual(["bold", 'h:{"level":4}', "alert:CAUTION"]);
  });

  it("keeps shortcuts and toolbar contributors off direct action calls", () => {
    const keys = read("features/keyboardShortcuts.ts");

    expect(keys).not.toContain("if (editor) showSearchOverlay(editor)");
    expect(keys).not.toContain("pasteMarkdownIntoEditor");
    expect(read("features/emojiPicker.ts")).not.toContain(
      "action: () => {\n            const anchorEl",
    );
    expect(read("features/tableInsert.ts")).not.toContain(
      "action: () => showPanelsInsertDialog(editor)",
    );
  });

  it("maps each keyboard shortcut to a declared command id", async () => {
    const reg = await import("../../webview/core/editorCommands");
    const src = read("features/keyboardShortcuts.ts");
    const ids = [...src.matchAll(/id: "([^"]+)"/g)].map((m) => m[1]);

    expect([...new Set(ids)].sort()).toEqual([
      "link.edit",
      "markdown.copy",
      "markdown.paste",
      "search.open",
    ]);
    for (const id of ids) {
      expect(reg.EDITOR_COMMAND_IDS).toContain(id);
    }
  });
});

describe("AI requirement (ADR 0016)", () => {
  it("hides commands whose provider is Disabled from every webview listing", async () => {
    const reg = await import("../../webview/core/editorCommands");
    const { setAiState } = await import("../../webview/core/aiState");

    setAiState({ text: false, vision: false });
    expect(reg.isCommandAvailable("selection.askAi")).toBe(false);
    expect(reg.isCommandAvailable("format.bold")).toBe(true);
    const offIds = reg.listEditorCommands().map((m) => m.id);
    expect(offIds).not.toContain("selection.askAi");
    expect(offIds).toContain("format.bold");

    setAiState({ text: true, vision: false });
    expect(reg.isCommandAvailable("selection.askAi")).toBe(true);
    const onIds = reg.listEditorCommands().map((m) => m.id);
    expect(onIds).toContain("selection.askAi");
    setAiState({ text: false, vision: false });
  });
});
