/**
 * Curated Flow theme presets (spec 001-themes, ADR 0004): every preset applies
 * to the real production editor surface in Light and Dark, and each palette
 * frame captures a fresh acceptance screenshot of both modes.
 */
import { test, expect, type Frame } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import {
  FLOW_THEME_PICKER_OPTIONS,
  FLOW_THEME_PRESETS,
  type FlowThemeModePalette,
} from "../../shared/flowThemePresets";
import type { FlowThemeMode } from "../../shared/flowThemeHtml";

const SCREENSHOT_DIR = path.resolve("specs/001-themes/acceptance/themes");
const CONTROLS_SCREENSHOT_DIR = path.resolve(
  "specs/204-theme-contrast/acceptance/theme-contrast",
);
const EVENING_SCREENSHOT_DIR = path.resolve(
  "specs/208-evening-mode/acceptance/evening-mode",
);

const THEME_MARKDOWN = `# Website Redesign: requirements

Everything a business needs to launch a **new website** in three working days — without skipping a single \`design review\` check. Review the [release plan](https://example.com) before rollout.

> This page is the source of truth for the Q4 release. Changes go through review in the release plan.

\`\`\`ts
// keep the retry budget small
const retry = { attempts: 3, backoff: "exponential" };
await publish(page.id, retry);
\`\`\`

- [x] Review sitemap
- [ ] Publish pages

| Stage | Owner | SLA |
| :--- | :--- | ---: |
| Review | Ops | 1 day |
`;

type EditorWindow = Window & {
  editorAPI?: {
    isReady?: () => boolean;
    setMarkdown?: (markdown: string) => void;
  };
};

type SwitcherWindow = Window & {
  themeSwitcherAPI?: {
    updates: Array<{ key: string; value: unknown }>;
    setTheme(theme: FlowThemeMode, preset?: string): void;
    openMenu(anchorSelector: string): void;
  };
};

function rgb(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${r}, ${g}, ${b})`;
}

async function seedFrame(
  frame: Frame,
  presetId: string,
  mode: "light" | "dark",
): Promise<void> {
  await frame.waitForFunction(() => {
    const w = window as EditorWindow;
    return Boolean(w.editorAPI?.isReady?.());
  });
  await frame.evaluate(
    ({ preset, theme }) => {
      for (const el of [document.documentElement, document.body]) {
        el.setAttribute("data-theme", theme);
        el.setAttribute("data-theme-preset", preset);
      }
      document.documentElement.style.colorScheme = theme;
    },
    { preset: presetId, theme: mode },
  );
  await frame.evaluate((markdown) => {
    (window as EditorWindow).editorAPI?.setMarkdown?.(markdown);
  }, THEME_MARKDOWN);
  await frame.evaluate(() => document.fonts.ready.then(() => true));
  await frame.waitForTimeout(300);
  await frame.evaluate(() => {
    document.getElementById("status")?.remove();
  });
}

async function resolvedToken(frame: Frame, token: string): Promise<string> {
  return frame.evaluate((name) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${name})`;
    probe.style.display = "none";
    document.body.appendChild(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  }, token);
}

async function expectCoreTokens(
  frame: Frame,
  mode: "light" | "dark",
  presetId: string,
  palette: FlowThemeModePalette,
): Promise<void> {
  expect(await resolvedToken(frame, "--color-bg")).toBe(rgb(palette.bg));
  expect(await resolvedToken(frame, "--color-bg-sidebar")).toBe(
    rgb(palette.surface),
  );
  expect(await resolvedToken(frame, "--color-border")).toBe(
    rgb(palette.border),
  );
  expect(await resolvedToken(frame, "--color-fg")).toBe(rgb(palette.text));
  expect(await resolvedToken(frame, "--color-accent")).toBe(
    rgb(palette.accent),
  );
  expect(await resolvedToken(frame, "--color-accent-text")).toBe(
    rgb(palette.accentInk),
  );
  expect(await resolvedToken(frame, "--color-fg-link")).toBe(
    rgb(palette.accentInk),
  );
  expect(await resolvedToken(frame, "--code-bg")).toBe(rgb(palette.codeBg));
  expect(
    await frame.evaluate(() => ({
      htmlTheme: document.documentElement.dataset.theme,
      bodyTheme: document.body.dataset.theme,
      htmlPreset: document.documentElement.dataset.themePreset,
      bodyPreset: document.body.dataset.themePreset,
    })),
  ).toEqual({
    htmlTheme: mode,
    bodyTheme: mode,
    htmlPreset: presetId,
    bodyPreset: presetId,
  });
}

test.describe("Curated Flow theme presets", () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    fs.mkdirSync(CONTROLS_SCREENSHOT_DIR, { recursive: true });
    fs.mkdirSync(EVENING_SCREENSHOT_DIR, { recursive: true });
  });

  for (const preset of FLOW_THEME_PRESETS) {
    test(`${preset.name} renders the production editor in Light and Dark`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1940, height: 760 });
      await page.goto("/themes.html");
      const light = page.frame({ name: "light" });
      const dark = page.frame({ name: "dark" });
      expect(light).not.toBeNull();
      expect(dark).not.toBeNull();
      if (!light || !dark) return;

      await seedFrame(light, preset.id, "light");
      await seedFrame(dark, preset.id, "dark");
      await expectCoreTokens(light, "light", preset.id, preset.light);
      await expectCoreTokens(dark, "dark", preset.id, preset.dark);

      await page.evaluate(
        ({ name }) => {
          const lightName = document.getElementById("light-name");
          const darkName = document.getElementById("dark-name");
          if (lightName) lightName.textContent = `${name} · Light`;
          if (darkName) darkName.textContent = `${name} · Dark`;
        },
        { name: preset.name },
      );
      if (process.env.FLOW_ACCEPTANCE_CAPTURE === "1") {
        await page.mouse.move(0, 0);
        await page.locator("#board").screenshot({
          path: path.join(SCREENSHOT_DIR, `${preset.id}.png`),
          animations: "disabled",
          caret: "hide",
        });
      }
    });
  }

  for (const mode of ["light", "dark"] as const) {
    test(`theme controls keep legible button, input, switch, and chip pairs (${mode})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 800, height: 460 });
      await page.goto(`/theme-controls?theme=${mode}&preset=warm-editorial`);
      await page.waitForFunction(
        () => document.body.dataset.controlsReady === "true",
      );
      await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
      await expect(page.locator("html")).toHaveAttribute(
        "data-theme-preset",
        "warm-editorial",
      );
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await page.waitForTimeout(100);

      const result = await page.evaluate(() => {
        type RGBA = [number, number, number, number];
        const parse = (value: string): RGBA => {
          const srgb = value.match(
            /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)/,
          );
          if (srgb) {
            return [
              Number(srgb[1]) * 255,
              Number(srgb[2]) * 255,
              Number(srgb[3]) * 255,
              srgb[4] === undefined ? 1 : Number(srgb[4]),
            ];
          }
          const m = value.match(/rgba?\(([^)]+)\)/);
          if (!m) throw new Error(`not a colour: ${value}`);
          const p = m[1].split(",").map((x) => Number(x.trim()));
          return [p[0], p[1], p[2], p[3] ?? 1];
        };
        const composite = (fg: RGBA, bg: RGBA): RGBA => {
          const a = fg[3];
          return [
            fg[0] * a + bg[0] * (1 - a),
            fg[1] * a + bg[1] * (1 - a),
            fg[2] * a + bg[2] * (1 - a),
            1,
          ];
        };
        const lum = (c: RGBA): number => {
          const [r, g, b] = c.slice(0, 3).map((x) => {
            const v = x / 255;
            return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const ratio = (fg: RGBA, bg: RGBA): number => {
          const f = composite(fg, bg);
          const a = lum(f);
          const b = lum(bg);
          return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        };
        const failures: string[] = [];
        const check = (
          label: string,
          fg: RGBA,
          bg: RGBA,
          minimum = 4.5,
        ): void => {
          const r = ratio(fg, bg);
          if (r < minimum) {
            failures.push(`${label} ${r.toFixed(2)}:1 < ${minimum}:1`);
          }
        };
        const q = <T extends Element>(sel: string): T => {
          const el = document.querySelector<T>(sel);
          if (!el) throw new Error(`Missing ${sel}`);
          return el;
        };
        const cardBg = parse(
          getComputedStyle(q(".theme-controls-card")).backgroundColor,
        );
        const colors = (sel: string) => {
          const style = getComputedStyle(q(sel));
          const bg = parse(style.backgroundColor);
          return {
            fg: parse(style.color),
            bg: bg[3] < 1 ? composite(bg, cardBg) : bg,
          };
        };

        const primary = colors(".ui-button-primary");
        check("primary", primary.fg, primary.bg);
        const secondary = colors(".ui-button-secondary");
        check("secondary", secondary.fg, secondary.bg);
        const danger = colors(".ui-button-danger-solid");
        check("danger solid", danger.fg, danger.bg);
        const inputEl = q<HTMLInputElement>(".ui-input");
        const inputStyle = getComputedStyle(inputEl);
        check(
          "input",
          parse(inputStyle.color),
          parse(inputStyle.backgroundColor),
        );
        const placeholder = getComputedStyle(inputEl, "::placeholder");
        check(
          "input placeholder",
          parse(placeholder.color),
          parse(inputStyle.backgroundColor),
        );
        const switches = document.querySelectorAll(".ui-switch");
        if (switches.length !== 2) {
          failures.push(`expected 2 switches, found ${switches.length}`);
        }
        switches.forEach((sw, index) => {
          const thumb = parse(
            getComputedStyle(sw.querySelector(".ui-switch-thumb")!)
              .backgroundColor,
          );
          const track = parse(
            getComputedStyle(sw.querySelector(".ui-switch-track")!)
              .backgroundColor,
          );
          check(`switch ${index} thumb/track`, thumb, track, 3);
          check(`switch ${index} track/card`, track, cardBg, 3);
        });
        for (const [selector, label] of [
          [".ui-chip-info", "info chip"],
          [".ui-chip-warning", "warning chip"],
          [".ui-chip-accent", "accent chip"],
        ] as const) {
          const c = colors(selector);
          check(label, c.fg, c.bg);
        }
        return {
          failures,
          primaryBg: getComputedStyle(q(".ui-button-primary")).backgroundColor,
        };
      });

      expect(result.failures).toEqual([]);
      expect(result.primaryBg).toBe(
        mode === "light" ? "rgb(176, 84, 56)" : "rgb(188, 75, 40)",
      );

      if (process.env.FLOW_ACCEPTANCE_CAPTURE === "1") {
        await page.mouse.move(0, 0);
        await page.screenshot({
          path: path.join(
            CONTROLS_SCREENSHOT_DIR,
            mode === "light" ? "theme-controls.png" : "theme-controls-dark.png",
          ),
          animations: "disabled",
          caret: "hide",
        });
      }
    });
  }

  test("status-bar theme switcher switches themes and mode with live swatches", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 860, height: 620 });
    await page.goto("/theme-switcher.html");
    const button = page.locator(".flow-status-theme");
    const picker = page.locator(".flow-theme-picker");
    const modeToggle = page.locator(".flow-status-mode-toggle");

    await expect(button).toHaveAttribute("aria-label", "Theme: Flow");
    await expect(modeToggle).toHaveAttribute(
      "aria-label",
      "Switch to Evening mode",
    );
    await expect(modeToggle.locator(".codicon-sun")).toHaveCount(1);
    await expect(page.locator(".flow-status-host-item")).toHaveCount(2);
    await expect(page.locator(".flow-status-host-item").first()).toContainText(
      "Graph",
    );
    await expect(page.locator(".flow-status-host-item").nth(1)).toContainText(
      "279 words",
    );

    await button.click();
    await expect(picker).toHaveAttribute("data-open", "true");
    const cards = picker.locator(".flow-theme-card");
    await expect(cards).toHaveCount(FLOW_THEME_PICKER_OPTIONS.length);
    await expect(
      picker.locator('.flow-theme-card[data-theme-preset="flow"]'),
    ).toHaveAttribute("aria-checked", "true");
    await expect(picker.locator(".flow-theme-swatch-part")).toHaveCount(
      FLOW_THEME_PICKER_OPTIONS.length * 4,
    );

    await picker.locator('[data-theme-preset="rose-lumiere"]').click();
    await expect(picker).not.toHaveAttribute("data-open", "true");
    await expect(button).toContainText("Rosé Lumière");
    await expect(button).toHaveAttribute("aria-label", "Theme: Rosé Lumière");
    await expect(page.locator("html")).toHaveAttribute(
      "data-theme-preset",
      "rose-lumiere",
    );
    await expect(button).toBeFocused();

    await button.click();
    await expect(picker).toHaveAttribute("data-open", "true");
    await expect(
      picker.locator('[data-theme-preset="rose-lumiere"]'),
    ).toHaveAttribute("aria-checked", "true");
    await expect(
      picker.locator('[data-theme-preset="rose-lumiere"]'),
    ).toBeFocused();
    const lightSwatches = await picker
      .locator('[data-theme-preset="rose-lumiere"] .flow-theme-swatch-part')
      .evaluateAll((parts) =>
        parts.map((part) => getComputedStyle(part).backgroundColor),
      );
    expect(lightSwatches).toEqual([
      rgb("#FCF8F8"),
      rgb("#F5ECEE"),
      rgb("#C95D76"),
      rgb("#2E1F24"),
    ]);
    if (process.env.FLOW_ACCEPTANCE_CAPTURE === "1") {
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "theme-switcher.png"),
        animations: "disabled",
        caret: "hide",
      });
    }

    await page.keyboard.press("Escape");
    await expect(picker).not.toHaveAttribute("data-open", "true");
    await expect(button).toBeFocused();

    await modeToggle.click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("html")).toHaveAttribute(
      "data-flow-mode",
      "evening",
    );
    await expect(page.locator("body")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator(".editor-paper")).toHaveAttribute(
      "data-theme",
      "light",
    );
    await expect(modeToggle).toHaveAttribute(
      "aria-label",
      "Switch to Night mode",
    );
    await expect(modeToggle.locator(".codicon-sun-horizon")).toHaveCount(1);
    await expect(modeToggle.locator(".flow-status-icon svg")).toHaveCount(1);

    await button.click();
    await expect(picker).toHaveAttribute("data-open", "true");
    const eveningSwatches = await picker
      .locator('[data-theme-preset="rose-lumiere"] .flow-theme-swatch-part')
      .evaluateAll((parts) =>
        parts.map((part) => getComputedStyle(part).backgroundColor),
      );
    expect(eveningSwatches).toEqual([
      rgb("#1B1416"),
      rgb("#261C1F"),
      rgb("#E87A93"),
      rgb("#F4EBEF"),
    ]);
    if (process.env.FLOW_ACCEPTANCE_CAPTURE === "1") {
      await page.screenshot({
        path: path.join(EVENING_SCREENSHOT_DIR, "evening-statusbar.png"),
        animations: "disabled",
        caret: "hide",
      });
    }
    await page.keyboard.press("Escape");

    await modeToggle.click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-flow-mode",
      "dark",
    );
    await expect(page.locator(".editor-paper")).toHaveAttribute(
      "data-theme",
      "dark",
    );
    await expect(modeToggle).toHaveAttribute(
      "aria-label",
      "Switch to Daylight mode",
    );

    await modeToggle.click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-flow-mode",
      "light",
    );
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(modeToggle).toHaveAttribute(
      "aria-label",
      "Switch to Evening mode",
    );
    expect(
      await page.evaluate(
        () => (window as SwitcherWindow).themeSwitcherAPI?.updates,
      ),
    ).toEqual([
      { key: "flow.themePreset", value: "rose-lumiere" },
      { key: "flow.theme", value: "evening" },
      { key: "flow.theme", value: "dark" },
      { key: "flow.theme", value: "light" },
    ]);
  });

  test("Evening keeps the active preset's light paper tokens inside dark chrome and scopes overlays by origin", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 860, height: 620 });
    await page.goto("/theme-switcher.html");

    for (const [mode, presetId] of [
      ["evening", "flow"],
      ["evening", "rose-lumiere"],
    ] as const) {
      const preset = FLOW_THEME_PRESETS.find((p) => p.id === presetId);
      await page.evaluate(
        ({ theme, preset }) =>
          (window as SwitcherWindow).themeSwitcherAPI?.setTheme(theme, preset),
        { theme: mode, preset: presetId as never },
      );
      const tokens = await page.evaluate(() => {
        const probe = (target: Element, name: string): string => {
          const span = document.createElement("span");
          span.style.color = `var(${name})`;
          span.style.display = "none";
          target.appendChild(span);
          const value = getComputedStyle(span).color;
          span.remove();
          return value;
        };
        const paper = document.querySelector(".editor-paper")!;
        return {
          paperTheme: paper.getAttribute("data-theme"),
          paperBg: probe(paper, "--color-bg"),
          chromeBg: probe(document.body, "--color-bg"),
          chromeSidebar: probe(document.body, "--color-bg-sidebar"),
        };
      });
      const expected = preset ?? {
        id: "flow",
        light: {
          bg: "#FFFFFF",
          surface: "#FAFAF9",
          border: "#E9E9E7",
          text: "#37352F",
          accent: "#155DFF",
        },
        dark: {
          bg: "#1F1E1B",
          surface: "#1C1B18",
          border: "#34322D",
          text: "#E6E1D8",
          accent: "#78A4FF",
        },
      };
      expect(tokens.paperTheme).toBe("light");
      expect(tokens.paperBg).toBe(rgb(expected.light.bg));
      expect(tokens.chromeBg).toBe(rgb(expected.dark.bg));
      expect(tokens.chromeSidebar).toBe(rgb(expected.dark.surface));
      if (process.env.FLOW_ACCEPTANCE_CAPTURE === "1") {
        await page.screenshot({
          path: path.join(EVENING_SCREENSHOT_DIR, `evening-${presetId}.png`),
          animations: "disabled",
          caret: "hide",
        });
      }
    }

    await page.evaluate(() =>
      (window as SwitcherWindow).themeSwitcherAPI?.setTheme("evening", "flow"),
    );
    await page.evaluate(() =>
      (window as SwitcherWindow).themeSwitcherAPI?.openMenu(
        ".markdown-editor a",
      ),
    );
    const paperMenuBg = await page.evaluate(() => {
      const menu = document.querySelector(".ui-menu");
      return menu ? getComputedStyle(menu).backgroundColor : null;
    });
    const paperLightBg = await page.evaluate(() => {
      const probe = document.createElement("span");
      const paper = document.querySelector(".editor-paper")!;
      probe.style.backgroundColor = "var(--color-bg-raised)";
      probe.style.display = "none";
      paper.appendChild(probe);
      const value = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return value;
    });
    expect(paperMenuBg).toBe(paperLightBg);

    await page.keyboard.press("Escape");
    await page.evaluate(() =>
      (window as SwitcherWindow).themeSwitcherAPI?.openMenu(
        ".flow-status-theme",
      ),
    );
    const chromeMenuBg = await page.evaluate(() => {
      const menu = document.querySelector(".ui-menu");
      return menu ? getComputedStyle(menu).backgroundColor : null;
    });
    const chromeBg = await page.evaluate(() => {
      const probe = document.createElement("span");
      probe.style.backgroundColor = "var(--color-bg-raised)";
      probe.style.display = "none";
      document.body.appendChild(probe);
      const value = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return value;
    });
    expect(chromeMenuBg).toBe(chromeBg);
    expect(chromeMenuBg).not.toBe(paperMenuBg);
    if (process.env.FLOW_ACCEPTANCE_CAPTURE === "1") {
      await page.screenshot({
        path: path.join(EVENING_SCREENSHOT_DIR, "evening-chrome-menu.png"),
        animations: "disabled",
        caret: "hide",
      });
    }
  });
});
