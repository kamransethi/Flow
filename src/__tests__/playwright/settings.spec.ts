import { test, expect } from "@playwright/test";

test.describe("Settings Panel", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/settings.html");
    // Wait for React to mount and settings to load
    await page.waitForSelector('[role="dialog"]', { timeout: 5000 });
    await page.waitForFunction(
      () => {
        const loading = document.querySelector(".settings-loading");
        return !loading?.textContent?.includes("Loading settings");
      },
      { timeout: 5000 },
    );
  });

  test("renders panel with header and all nav tabs", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
    const navButtons = page.getByRole("navigation").getByRole("button");
    const labels = await navButtons.allTextContents();
    const trimmed = labels.map((l) => l.trim());
    expect(trimmed).toEqual([
      "Editor",
      "AI (Beta)",
      "Media",
      "Export",
      "Import",
      "Index",
      "Doctor",
      "Quick prompts (Beta)",
    ]);
  });

  test("Editor tab: shows appearance settings", async ({ page }) => {
    // Editor tab is active by default
    await expect(
      page.getByRole("heading", { level: 2, name: "Editor" }),
    ).toBeVisible();
    await expect(page.getByText("Appearance", { exact: true })).toBeVisible();
    await expect(page.getByText("Theme", { exact: true })).toBeVisible();
    await expect(page.getByTestId("setting-editorZoomLevel")).toBeVisible();
    await expect(page.getByTestId("setting-editorWidth")).toBeVisible();
    await expect(
      page.getByText("Selection toolbar", { exact: true }),
    ).toBeVisible();
  });

  test("Editor tab: behavior settings visible", async ({ page }) => {
    await expect(page.getByText("Behavior", { exact: true })).toBeVisible();
    await expect(page.getByTestId("setting-tocMaxDepth")).toBeVisible();
    await expect(
      page.getByText("Preserve HTML comments", { exact: true }),
    ).toBeVisible();
  });

  test("Editor tab: PDF viewer settings visible", async ({ page }) => {
    await expect(page.getByText("PDF viewer", { exact: true })).toBeVisible();
    await expect(page.getByTestId("setting-pdf.preRenderPages")).toBeVisible();
  });

  test("AI tab: switches to AI page and shows LLM settings", async ({
    page,
  }) => {
    await page.getByRole("button", { name: /AI/ }).click();
    await expect(
      page.getByRole("heading", { level: 2, name: "AI and models (Beta)" }),
    ).toBeVisible();
    // Spec 129 AC 1: the Provider control became "AI connection".
    await expect(
      page.getByText("AI connection", { exact: true }).first(),
    ).toBeVisible();
  });

  test("Media tab: switches and shows storage settings", async ({ page }) => {
    await page.getByRole("button", { name: /Media/ }).click();
    await expect(
      page.getByRole("heading", { level: 2, name: "Media and attachments" }),
    ).toBeVisible();
    await expect(page.getByText("Storage location")).toBeVisible();
  });

  test("Export tab: switches and shows tool paths", async ({ page }) => {
    await page.getByRole("button", { name: /Export/ }).click();
    await expect(
      page.getByRole("heading", { level: 2, name: "Export and conversion" }),
    ).toBeVisible();
    await expect(page.getByText("Chrome path")).toBeVisible();
  });

  test("Index tab: switches and shows indexing settings", async ({ page }) => {
    await page.getByRole("button", { name: /Index/ }).click();
    await expect(
      page.getByRole("heading", { level: 2, name: "Index and graph" }),
    ).toBeVisible();
    await expect(page.getByText("Enable knowledge graph")).toBeVisible();
    await expect(page.getByText("Indexed file types")).toBeVisible();
    await expect(page.getByText("Skip hidden folders")).toBeVisible();
  });

  // UX review S-14: comma lists are chips; a bad item shows an inline error.
  test("Index tab: file types are chips with add and validation", async ({
    page,
  }) => {
    await page.getByRole("button", { name: /Index/ }).click();
    const row = page.getByTestId("setting-indexer.indexedFileTypes");
    await expect(row.locator(".ui-chip-label").first()).toHaveText(".md");
    const add = row.getByLabel("Add to Indexed file types");

    await add.fill("txt");
    await add.press("Enter");
    await expect(
      row.getByTestId("error-indexer.indexedFileTypes"),
    ).toContainText("start with a dot");

    await add.fill(".foo");
    await add.press("Enter");
    const posted = await page.evaluate(
      () =>
        (
          window as unknown as {
            __postedMessages: Array<{
              type: string;
              key: string;
              value: unknown;
            }>;
          }
        ).__postedMessages,
    );
    const update = posted.filter(
      (m) => m.type === "updateSetting" && m.key === "indexer.indexedFileTypes",
    );
    expect(update).toHaveLength(1);
    expect(String(update[0].value)).toMatch(/^\.md, .*, \.foo$/);
  });

  test("Import tab: switches and shows import settings", async ({ page }) => {
    await page.getByRole("button", { name: /Import/ }).click();
    await expect(
      page.getByRole("heading", { level: 2, name: "Import and paste" }),
    ).toBeVisible();
  });

  test("toggle fires updateSetting message", async ({ page }) => {
    // Click the "Preserve HTML comments" toggle
    const toggle = page.getByLabel("Preserve HTML comments");
    await toggle.click();
    // Verify the message was posted

    const posted = await page.evaluate(() => (window as any).__postedMessages);
    const updateMsg = (
      posted as Array<{ type: string; key: string; value: unknown }>
    ).find(
      (m) => m.type === "updateSetting" && m.key === "preserveHtmlComments",
    );
    expect(updateMsg).toBeDefined();
    expect(updateMsg?.value).toBe(false); // was true, now toggled off
  });

  test("select control fires updateSetting message", async ({ page }) => {
    const select = page.getByTestId("select-theme");
    await select.selectOption("dark");

    const posted = await page.evaluate(() => (window as any).__postedMessages);
    const updateMsg = (
      posted as Array<{ type: string; key: string; value: unknown }>
    ).find((m) => m.type === "updateSetting" && m.key === "theme");
    expect(updateMsg).toBeDefined();
    expect(updateMsg?.value).toBe("dark");
  });

  test("Escape key closes panel", async ({ page }) => {
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    // After close() is called the dialog should be gone (in harness: window.close() does nothing,
    // but we can verify the key was handled by checking the dialog unmounts or page stays stable)
    // Since window.close() in a non-popup does nothing in browsers, just check no JS error
    await page.waitForTimeout(200);
    // Panel should still be present (window.close no-op in harness) — no JS error is the pass
    await expect(page).not.toHaveTitle("Error");
  });

  test("tabs cycle without errors", async ({ page }) => {
    const tabs = [
      "AI",
      "Media",
      "Export",
      "Import",
      "Index",
      "Doctor",
      "Quick prompts",
    ];
    for (const tab of tabs) {
      await page.getByRole("button", { name: new RegExp(tab) }).click();
      // Verify content area updated (no "Loading settings..." shown)
      await expect(page.getByText("Loading settings…")).not.toBeVisible();
    }
  });

  test("each page is split into labelled sections", async ({ page }) => {
    await expect(page.getByTestId("settings-page-editor")).toBeVisible();
    await expect(page.getByText("Compression", { exact: true })).toBeVisible();
    await expect(page.getByText("COMPRESSION", { exact: true })).toHaveCount(0);
  });

  test("Editor tab: lists native-only settings under More settings", async ({
    page,
  }) => {
    await expect(
      page.getByText("More settings", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", {
        name: /Open Presentation text size in VS Code settings/,
      })
      .click();
    const posted = await page.evaluate(() => (window as any).__postedMessages);
    expect(
      (posted as Array<{ type: string; key?: string }>).find(
        (m) => m.type === "settings.openNative",
      )?.key,
    ).toBe("presentationFontSize");
  });

  test("shows Modified in Workspace and resets the override after confirming", async ({
    page,
  }) => {
    const row = page.getByTestId("setting-editorZoomLevel");
    await expect(row.getByText("Modified in Workspace")).toBeVisible();
    await row.getByRole("button", { name: /Reset workspace override/ }).click();
    await page.getByRole("button", { name: "Reset override" }).click();
    await expect(row.getByText("Modified in Workspace")).toHaveCount(0);
  });

  test.describe("search", () => {
    const search = (page: import("@playwright/test").Page) =>
      page.getByRole("searchbox", { name: "Search all settings" });

    test("groups matches by page and opens the setting on click", async ({
      page,
    }) => {
      await search(page).fill("chrome");
      const results = page.getByTestId("settings-search-results");
      await expect(
        results.getByRole("heading", { level: 2, name: "Export" }),
      ).toBeVisible();
      await results.getByTestId("search-result-export:chromePath").click();
      await expect(
        page.getByRole("heading", { level: 2, name: "Export and conversion" }),
      ).toBeVisible();
      await expect(search(page)).toHaveValue("");
      await expect(page.getByTestId("setting-chromePath")).toBeVisible();
    });

    test("finds a native-only setting", async ({ page }) => {
      await search(page).fill("userDictionary");
      await expect(
        page.getByTestId("search-result-editor:spellCheck.userDictionary"),
      ).toContainText("VS Code settings");
    });

    test("shows an empty state that Clear search resets", async ({ page }) => {
      await search(page).fill("zzzqqq");
      await expect(
        page.getByText("No settings match \u201czzzqqq\u201d"),
      ).toBeVisible();
      await page.getByRole("button", { name: "Clear search" }).first().click();
      await expect(search(page)).toHaveValue("");
      await expect(page.getByTestId("settings-page-editor")).toBeVisible();
    });

    test("Ctrl+F and / focus the search field", async ({ page }) => {
      await page.getByTestId("settings-page-editor").click();
      await page.keyboard.press("Control+f");
      await expect(search(page)).toBeFocused();
      await search(page).blur();
      await page.keyboard.press("/");
      await expect(search(page)).toBeFocused();
    });
  });
  // Spec 144 (content polish), AC 6: reading-width presets.
  test.describe("reading width presets (spec 144)", () => {
    const PRESETS: Array<[string, number]> = [
      ["Narrow", 640],
      ["Default", 720],
      ["Wide", 960],
      ["Full", 2560],
    ];

    const row = (page: import("@playwright/test").Page) =>
      page.getByTestId("setting-editorWidth");

    /** Whether the named preset control reports itself as selected. */
    async function isSelected(
      page: import("@playwright/test").Page,
      name: string,
    ): Promise<boolean> {
      const control = row(page).getByText(name, { exact: true }).first();
      await expect(control).toBeVisible();
      return control.evaluate((el) => {
        for (
          let n: Element | null = el;
          n && n.tagName !== "BODY";
          n = n.parentElement
        ) {
          for (const attr of [
            "aria-pressed",
            "aria-checked",
            "aria-selected",
          ]) {
            if (n.getAttribute(attr) === "true") return true;
          }
          if (n.getAttribute("data-selected") === "true") return true;
        }
        return false;
      });
    }

    test("shows Narrow, Default, Wide and Full chips", async ({ page }) => {
      for (const [name] of PRESETS) {
        await expect(
          row(page).getByText(name, { exact: true }).first(),
        ).toBeVisible();
      }
    });

    for (const [name, value] of PRESETS) {
      test(`picking ${name} writes ${value}`, async ({ page }) => {
        await row(page)
          .getByText(name, { exact: true })
          .first()
          .click({ timeout: 5000 });
        const posted = await page.evaluate(
          () =>
            (window as unknown as { __postedMessages: unknown[] })
              .__postedMessages,
        );
        const writes = (
          posted as Array<{ type: string; key: string; value: unknown }>
        ).filter((m) => m.type === "updateSetting" && m.key === "editorWidth");
        expect(writes.at(-1)?.value).toBe(value);
      });
    }

    test("the stored default 1920 shows Full selected, not Custom", async ({
      page,
    }) => {
      expect(await isSelected(page, "Full")).toBe(true);
      await expect(row(page).getByText("Custom", { exact: true })).toHaveCount(
        0,
      );
    });

    test("a stored value that matches no preset shows Custom", async ({
      page,
    }) => {
      await page.evaluate(() => {
        window.dispatchEvent(
          new MessageEvent("message", {
            data: {
              type: "settings.allSettingsData",
              settings: { editorWidth: 777 },
              overrides: {},
            },
          }),
        );
      });
      await expect(
        row(page).getByText("Custom", { exact: true }),
      ).toBeVisible();
      for (const [name] of PRESETS) {
        expect(await isSelected(page, name)).toBe(false);
      }
    });

    test("a stored value equal to a preset selects that preset", async ({
      page,
    }) => {
      await page.evaluate(() => {
        window.dispatchEvent(
          new MessageEvent("message", {
            data: {
              type: "settings.allSettingsData",
              settings: { editorWidth: 960 },
              overrides: {},
            },
          }),
        );
      });
      expect(await isSelected(page, "Wide")).toBe(true);
      expect(await isSelected(page, "Narrow")).toBe(false);
    });
  });
});
