import * as fs from "fs";
import * as path from "path";
import { EDITOR_COMMAND_META } from "../../../shared/editorCommandMeta";

const WEBVIEW = path.resolve(__dirname, "../../../webview");

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

describe("toolbar labels come from the command registry", () => {
  const registered = new Set<string>(
    EDITOR_COMMAND_META.flatMap((meta) => [meta.label]),
  );
  const files = [
    path.join(WEBVIEW, "BubbleMenuView.ts"),
    ...sourceFiles(path.join(WEBVIEW, "toolbar")),
  ];

  it("scans the toolbar sources", () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it("never types the label of a registered command inline", () => {
    const literal =
      /\b(?:label|title|aria-label|ariaLabel)\s*[:=]\s*\{?\s*"([^"]+)"/g;
    const offenders: string[] = [];
    for (const file of files) {
      const text = fs.readFileSync(file, "utf8");
      for (const match of text.matchAll(literal)) {
        if (registered.has(match[1])) {
          offenders.push(`${path.relative(WEBVIEW, file)}: "${match[1]}"`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
