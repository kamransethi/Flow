import * as fs from "fs";
import * as path from "path";

const root = path.resolve(__dirname, "../../..");
const pkg = JSON.parse(
  fs.readFileSync(path.join(root, "package.json"), "utf8"),
);

describe("Open in Flow editor tab icon (spec 148 item 4)", () => {
  const command = pkg.contributes.commands.find(
    (c: { command: string }) => c.command === "flow.openFile",
  );

  it("uses the Flow waves logo for light and dark themes, not a codicon", () => {
    expect(command.icon).toEqual({
      light: "media/flow-tab-light.svg",
      dark: "media/flow-tab-dark.svg",
    });
  });

  it("ships explicit-colour SVGs, because editor/title icons are not tinted", () => {
    for (const file of [command.icon.light, command.icon.dark]) {
      const svg = fs.readFileSync(path.join(root, file), "utf8");
      expect(svg).not.toContain("currentColor");
      expect(svg).toMatch(/stroke="#[0-9a-fA-F]{6}"/);
      expect(svg).toContain("M3 7c3-3 6 3 9 0");
    }
  });
});
