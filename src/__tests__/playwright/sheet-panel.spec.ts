/**
 * Flow Sheets panel (spec 231) — real @ironcalc/workbook rendering, presets,
 * identity, title mapping, overlay editing contract, export, themes,
 * accessibility/narrow layout and 10k performance.
 */
import { test, expect, Page } from "@playwright/test";
import { settle } from "./playwrightWait";
import type {
  SheetColumn,
  SheetRow,
  SheetSnapshot,
} from "../../shared/payloads/sheetPayloads";

const SHEET_PAGE = "/sheet-panel.html";

const COLUMNS: SheetColumn[] = [
  {
    key: "title",
    label: "Title",
    kind: "derived",
    editable: false,
    derived: true,
    width: 240,
  },
  {
    key: "status",
    label: "Status",
    kind: "string",
    editable: true,
    derived: false,
    options: ["Not started", "In progress", "Blocked", "Done"],
    width: 120,
  },
  {
    key: "priority",
    label: "Priority",
    kind: "number",
    editable: true,
    derived: false,
    width: 96,
  },
  {
    key: "due",
    label: "Due",
    kind: "date",
    editable: true,
    derived: false,
    width: 118,
  },
  {
    key: "owner",
    label: "Owner",
    kind: "string",
    editable: true,
    derived: false,
    width: 140,
  },
  {
    key: "blocked_by",
    label: "Blocked by",
    kind: "string",
    editable: true,
    derived: false,
    width: 170,
  },
  {
    key: "links",
    label: "Links",
    kind: "derived",
    editable: false,
    derived: true,
    width: 72,
  },
  {
    key: "decision_owner",
    label: "Decision owner",
    kind: "string",
    editable: true,
    derived: false,
    width: 160,
  },
  {
    key: "done",
    label: "Done",
    kind: "boolean",
    editable: true,
    derived: false,
    width: 84,
  },
  {
    key: "estimate",
    label: "Estimate",
    kind: "number",
    editable: true,
    derived: false,
    width: 90,
  },
  {
    key: "reviewers",
    label: "Reviewers",
    kind: "array",
    editable: false,
    derived: false,
    width: 170,
  },
  {
    key: "tags",
    label: "Tags",
    kind: "array",
    editable: false,
    derived: false,
    width: 170,
  },
];

function iso(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function weekDates(): {
  monday: string;
  sunday: string;
  nextWeek: string;
  old: string;
} {
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const nextWeek = new Date(monday);
  nextWeek.setDate(monday.getDate() + 9);
  const old = new Date(monday);
  old.setDate(monday.getDate() - 10);
  return {
    monday: iso(monday),
    sunday: iso(sunday),
    nextWeek: iso(nextWeek),
    old: iso(old),
  };
}

function fixtureRows(): SheetRow[] {
  const w = weekDates();
  const base = (
    index: number,
    title: string,
    values: SheetRow["values"],
    linkCount = 0,
  ): SheetRow => ({
    path: `notes/${title.toLowerCase()}.md`,
    title,
    mtimeMs: 1700000000000 + index,
    values,
    linkCount,
  });
  return [
    base(
      0,
      "Alpha",
      {
        status: "Blocked",
        priority: 1,
        due: w.monday,
        owner: "[[Alice]]",
        blocked_by: ["[[Note B]]"],
        decision_owner: "[[Alice]]",
        done: false,
        estimate: 3,
        reviewers: ["[[Bob]]"],
        tags: ["work"],
      },
      2,
    ),
    base(1, "Beta", {
      status: "In progress",
      priority: 2,
      due: w.sunday,
      owner: "[[Bob]]",
      reviewers: ["[[Alice]]"],
      decision_owner: "[[Bob]]",
      done: false,
      estimate: 5,
      tags: ["work"],
    }),
    base(2, "Gamma", {
      status: "Done",
      priority: 3,
      due: w.nextWeek,
      owner: "[[Bob]]",
      decision_owner: "[[Alice]]",
      done: true,
      estimate: 2,
      tags: ["docs"],
    }),
    base(3, "Delta", {
      status: "Not started",
      priority: 4,
      due: w.old,
      decision_owner: "[[Bob]]",
      done: false,
      estimate: 1,
      tags: ["work"],
    }),
    base(4, "Epsilon", {
      status: "In progress",
      priority: 2,
      due: w.nextWeek,
      owner: "[[Alice|Ali]]",
      decision_owner: "[[Bob]]",
      done: false,
      estimate: 4,
      tags: ["ops"],
    }),
    base(5, "Zeta", {
      status: "Not started",
      priority: 5,
      due: w.nextWeek,
      assignee: "[[Carol]]",
      decision_owner: "[[Bob]]",
      done: false,
      estimate: 2,
      tags: ["ops"],
    }),
    base(6, "Eta", {
      status: "In progress",
      priority: 2,
      due: w.old,
      owner: "[[Bob]]",
      assignee: "[[Alice]]",
      decision_owner: "[[Bob]]",
      done: false,
      estimate: 6,
      tags: ["work"],
    }),
  ];
}

function fixtureSnapshot(me: string | null = "alice"): SheetSnapshot {
  return {
    columns: COLUMNS,
    rows: fixtureRows(),
    me,
    generatedAt: new Date().toISOString(),
  };
}

async function gotoSheet(
  page: Page,
  options: {
    snapshot?: SheetSnapshot | null;
    syntheticCount?: number;
    theme?: "light" | "dark";
  } = {},
): Promise<void> {
  const snapshot =
    options.snapshot === null
      ? null
      : (options.snapshot ??
        (options.syntheticCount ? null : fixtureSnapshot()));
  const snapshotJson = snapshot ? JSON.stringify(snapshot) : "";
  await page.addInitScript(
    (arg: {
      snapshotJson: string;
      syntheticCount: number;
      theme: "light" | "dark";
    }) => {
      const w = window as any;
      w.FLOW_SHEETS_INIT = { title: "Flow Sheets", theme: arg.theme };
      if (arg.syntheticCount) w.__sheetSyntheticCount = arg.syntheticCount;
      if (arg.snapshotJson) {
        w.__sheetInitialSnapshot = JSON.parse(arg.snapshotJson);
      }
    },
    {
      snapshotJson,
      syntheticCount: options.syntheticCount ?? 0,
      theme: options.theme ?? "light",
    },
  );
  await page.goto(SHEET_PAGE);
}

async function waitForModel(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      (window as any).sheetHarness?.isModelReady() === true &&
      document.querySelector(
        "[data-sheet-grid][data-sheet-model-ready='true']",
      ) !== null,
    null,
    { timeout: 20_000 },
  );
}

async function clickCell(
  page: Page,
  row: number,
  column: number,
): Promise<void> {
  await page.evaluate(
    ({ row, column }) => {
      (window as any).sheetHarness.getModel().setSelectedCell(row, column);
    },
    { row, column },
  );
  await settle(page);
  const rect = await page.evaluate(() => {
    const el = document.querySelector(
      ".ic-worksheet-cell-outline",
    ) as HTMLElement | null;
    if (!el) throw new Error("cell outline not found");
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
  await page.mouse.click(
    rect.x + Math.min(rect.width / 2, 18),
    rect.y + rect.height / 2,
  );
  await settle(page);
}

test.describe("Flow Sheets — generation and presets", () => {
  test("loads the real IronCalc model with typed cells, freeze, widths, CF and non-colour cues @smoke", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await gotoSheet(page);
    await waitForModel(page);

    await expect(page.locator(".ui-panel-shell")).toBeVisible();
    await expect(page.locator(".sheet-presets button")).toHaveCount(6);
    await expect(
      page.locator(".sheet-presets button[aria-pressed='true']"),
    ).toHaveText("Team");
    await expect(page.locator("[data-sheet-grid]")).toHaveAttribute(
      "data-sheet-row-count",
      "7",
    );
    await expect(page.locator(".flow-statusbar")).toBeVisible();

    const info = await page.evaluate(() => {
      const h = (window as any).sheetHarness;
      const m = h.getModel();
      return {
        buildMs: h.getBuildMs(),
        messages: h.getMessages().map((m: any) => m.type),
        frozenRows: m.getFrozenRowsCount(0),
        frozenCols: m.getFrozenColumnsCount(0),
        widths: [1, 2, 3, 4, 5, 6, 7].map((c: number) =>
          m.getColumnWidth(0, c),
        ),
        headers: [1, 2, 3, 4, 5, 6, 7].map((c: number) =>
          m.getCellContent(0, 1, c),
        ),
        cf: m.getConditionalFormattingList(0).map((r: any) => ({
          range: r.range,
          type: r.cf_rule.type,
          formula: r.cf_rule.formula,
        })),
        alphaStatus: m.getCellContent(0, 2, 2),
        alphaPriorityRaw: m.getCellContent(0, 2, 3),
        alphaPriorityDisplay: m.getFormattedCellValue(0, 2, 3),
        alphaDueDisplay: m.getFormattedCellValue(0, 2, 4),
        alphaOwner: m.getCellContent(0, 2, 5),
        alphaLinks: m.getCellContent(0, 2, 7),
        deltaOwner: m.getCellContent(0, 4, 5),
        gammaStatus: m.getCellContent(0, 7, 2),
        alphaStatusStyle: m.getCellStyle(0, 2, 2).style,
        gammaStatusStyle: m.getCellStyle(0, 7, 2).style,
        deltaOwnerStyle: m.getCellStyle(0, 4, 5).style,
        alphaPriorityStyle: m.getCellStyle(0, 2, 3).style,
        alphaDueStyle: m.getCellStyle(0, 2, 4).style,
      };
    });
    expect(info.frozenRows).toBe(1);
    expect(info.frozenCols).toBe(1);
    expect(info.widths).toEqual([240, 120, 96, 118, 140, 170, 72]);
    expect(info.headers).toEqual([
      "Title",
      "Status",
      "Priority",
      "Due",
      "Owner",
      "Blocked by",
      "Links",
    ]);
    expect(info.cf).toHaveLength(4);
    expect(info.cf.map((r: any) => r.type)).toEqual([
      "Formula",
      "Formula",
      "Formula",
      "Formula",
    ]);
    expect(info.cf.map((r: any) => r.formula)).toEqual(
      expect.arrayContaining([
        '$B2="Blocked"',
        '$B2="Done"',
        '$E2="Unassigned"',
        "AND(ISNUMBER($C2),$C2<=1)",
      ]),
    );
    expect(info.alphaStatus).toBe("Blocked");
    expect(info.gammaStatus).toBe("Done");
    expect(info.deltaOwner).toBe("Unassigned");
    expect(info.alphaOwner).toBe("[[Alice]]");
    expect(info.alphaPriorityRaw).toBe("1");
    expect(info.alphaPriorityDisplay).toMatch(/P1/);
    expect(info.alphaDueDisplay).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(info.alphaLinks).toBe("2");
    expect(info.alphaStatusStyle.font.b).toBe(true);
    expect(info.gammaStatusStyle.font.b).toBe(true);
    expect(info.deltaOwnerStyle.font.b).toBe(true);
    expect(info.alphaPriorityStyle.font.b).toBe(true);
    expect(info.alphaDueStyle.num_fmt).toBe("yyyy-mm-dd");
    // No workbook file is written: only the ready handshake and chrome status request.
    expect(
      info.messages.filter((t: string) => t.startsWith("sheetApply")),
    ).toEqual([]);
    expect(errors.filter((e) => !e.includes("ResizeObserver"))).toEqual([]);
  });

  test("presets filter by identity/dates/status and never post a write message (AC-007/AC-008)", async ({
    page,
  }) => {
    await gotoSheet(page);
    await waitForModel(page);

    const rowCount = () =>
      page.locator(".sheet-panel-body").getAttribute("data-sheet-row-count");
    const rowsInModel = () =>
      page.evaluate(() => {
        const m = (window as any).sheetHarness.getModel();
        const rows = m.getRowsWithData(0, 1);
        return Array.from(rows as Int32Array).filter((r) => r >= 2).length;
      });

    expect(await rowCount()).toBe("7");
    await page.locator(".sheet-presets button", { hasText: "Blocked" }).click();
    expect(await rowCount()).toBe("1");
    expect(await rowsInModel()).toBe(1);
    await expect(
      page.locator(".sheet-presets button", { hasText: "Blocked" }),
    ).toHaveAttribute("aria-pressed", "true");

    await page.locator(".sheet-presets button", { hasText: "Mine" }).click();
    expect(await rowCount()).toBe("3");

    await page
      .locator(".sheet-presets button", { hasText: "Needs my decision" })
      .click();
    expect(await rowCount()).toBe("2");

    await page
      .locator(".sheet-presets button", { hasText: "Due this week" })
      .click();
    expect(await rowCount()).toBe("2");

    await page
      .locator(".sheet-presets button", { hasText: "Unassigned" })
      .click();
    expect(await rowCount()).toBe("1");

    await page.locator(".sheet-presets button", { hasText: "Team" }).click();
    expect(await rowCount()).toBe("7");

    const messages = await page.evaluate(() =>
      (window as any).sheetHarness.getMessages().map((m: any) => m.type),
    );
    expect(messages.filter((t: string) => t.startsWith("sheetApply"))).toEqual(
      [],
    );
    expect(messages).not.toContain("sheetUndo");
    expect(messages).not.toContain("sheetExportSnapshot");
  });

  test("unresolved identity opens Team and Mine explains instead of guessing (AC-008)", async ({
    page,
  }) => {
    await gotoSheet(page, { snapshot: fixtureSnapshot(null) });
    await waitForModel(page);
    await expect(
      page.locator(".sheet-presets button[aria-pressed='true']"),
    ).toHaveText("Team");
    await expect(page.locator(".sheet-panel-body")).toHaveAttribute(
      "data-sheet-row-count",
      "7",
    );

    await page.locator(".sheet-presets button", { hasText: "Mine" }).click();
    await expect(page.locator(".ui-panel-status")).toContainText(
      "Mine needs your sheet identity",
    );
    await expect(page.locator(".ui-panel-status")).toContainText(
      "never guesses",
    );
    await page
      .locator(".sheet-presets button", { hasText: "Needs my decision" })
      .click();
    await expect(page.locator(".ui-panel-status")).toContainText(
      "Needs my decision needs your sheet identity",
    );
    await page
      .locator(".ui-panel-status button", { hasText: "Show Team" })
      .click();
    await expect(page.locator(".sheet-panel-body")).toHaveAttribute(
      "data-sheet-row-count",
      "7",
    );
  });

  test("sorts by regenerating from the typed index (D2)", async ({ page }) => {
    await gotoSheet(page);
    await waitForModel(page);
    const firstTitle = () =>
      page.evaluate(() =>
        (window as any).sheetHarness.getModel().getCellContent(0, 2, 1),
      );
    expect(await firstTitle()).toBe("Alpha");
    await page.selectOption("#sheet-sort", "priority");
    await page.locator("button[aria-label='Sort descending']").click();
    await page.waitForFunction(
      () =>
        (window as any).sheetHarness.getModel().getCellContent(0, 2, 1) ===
        "Zeta",
      null,
      { timeout: 10_000 },
    );
    expect(await firstTitle()).toBe("Zeta");
    const messages = await page.evaluate(() =>
      (window as any).sheetHarness.getMessages().map((m: any) => m.type),
    );
    expect(messages.filter((t: string) => t.startsWith("sheetApply"))).toEqual(
      [],
    );
  });
});

test.describe("Flow Sheets — mapped cells, title, export and contract", () => {
  test("clicking Title sends open-note and never writes or renames (AC-010/D4)", async ({
    page,
  }) => {
    await gotoSheet(page);
    await waitForModel(page);
    await page.evaluate(() => (window as any).sheetHarness.reset());
    await clickCell(page, 2, 1);
    const opened = await page.evaluate(() => (window as any).__lastOpenNote);
    expect(opened).toMatchObject({
      type: "sheetOpenNote",
      path: "notes/alpha.md",
    });
    expect(await page.locator("[data-sheet-cell-editor]").count()).toBe(0);
    const messages = await page.evaluate(() =>
      (window as any).sheetHarness.getMessages().map((m: any) => m.type),
    );
    expect(messages).toContain("sheetOpenNote");
    expect(messages).not.toContain("sheetApply");
  });

  test("only mapped editable cells get the overlay; derived Links and delete are read-only (AC-011/AC-013)", async ({
    page,
  }) => {
    await gotoSheet(page);
    await waitForModel(page);
    await page.evaluate(() => (window as any).sheetHarness.reset());

    // Derived Links column: no overlay, keyboard edit does nothing.
    await clickCell(page, 2, 7);
    await expect(page.locator("[data-sheet-cell-editor]")).toHaveCount(0);
    await page.keyboard.type("999");
    await page.keyboard.press("Enter");
    expect(await page.evaluate(() => (window as any).__lastApply)).toBeFalsy();

    // Mapped Status cell opens an accessible Flow overlay dropdown.
    await clickCell(page, 2, 2);
    const editor = page.locator("[data-sheet-cell-editor]");
    await expect(editor).toBeVisible();
    await expect(editor).toHaveAttribute("aria-label", "Edit Status for Alpha");
    await expect(
      page.getByLabel("Status for Alpha", { exact: true }),
    ).toHaveValue("Blocked");

    // No in-sheet row delete control; the grid is read-only (no toolbar buttons).
    await expect(page.locator("#ironcalc-root button")).toHaveCount(0);
    await page.locator(".ic-worksheet-sheet-canvas").click({ button: "right" });
    await expect(page.getByText("Delete", { exact: true })).toHaveCount(0);
  });

  test("overlay Apply sends one typed change and invalid values revert with a plain reason", async ({
    page,
  }) => {
    await gotoSheet(page);
    await waitForModel(page);
    await page.evaluate(() => (window as any).sheetHarness.reset());

    await clickCell(page, 2, 2);
    const select = page.getByLabel("Status for Alpha", { exact: true });
    await select.selectOption("Done");
    await page
      .locator("[data-sheet-cell-editor] button", { hasText: "Apply" })
      .click();
    const applied = await page.evaluate(() => (window as any).__lastApply);
    expect(applied).toMatchObject({
      type: "sheetApply",
      changes: [
        {
          notePath: "notes/alpha.md",
          key: "status",
          value: "Done",
          expectedMtime: fixtureRows()[0].mtimeMs,
        },
      ],
    });
    // Host acknowledges the write before the next edit is allowed.
    await page.evaluate(() => {
      (window as any).sheetHarness.dispatch({
        type: "sheetApplyResult",
        results: [{ notePath: "notes/alpha.md", key: "status", ok: true }],
        summary: {
          notesChanged: 1,
          cellsUpdated: 1,
          invalidValuesReverted: 0,
          conflictsStopped: 0,
          errors: 0,
          message:
            "1 note changed, 1 cell updated, 0 invalid values reverted, 0 conflicts stopped, 0 errors.",
        },
        canUndo: true,
      });
    });

    // Simulate invalid number entry (wrong kind) and the host revert response.
    await page.evaluate(() => (window as any).sheetHarness.reset());
    await clickCell(page, 2, 3);
    const input = page.getByLabel("Priority for Alpha", { exact: true });
    await expect(input).toHaveValue("1");
    await input.fill("abc");
    await input.press("Enter");
    const invalidApply = await page.evaluate(() => (window as any).__lastApply);
    expect(invalidApply.changes[0]).toMatchObject({
      notePath: "notes/alpha.md",
      key: "priority",
      value: "abc",
    });
    const summary = {
      notesChanged: 0,
      cellsUpdated: 0,
      invalidValuesReverted: 1,
      conflictsStopped: 0,
      errors: 0,
      message:
        "0 notes changed, 0 cells updated, 1 invalid value reverted, 0 conflicts stopped, 0 errors.",
    };
    await page.evaluate(
      (arg: { snapshotJson: string; summary: Record<string, unknown> }) => {
        const h = (window as any).sheetHarness;
        h.dispatch({
          type: "sheetApplyResult",
          results: [
            {
              notePath: "notes/alpha.md",
              key: "priority",
              ok: false,
              invalid: true,
              reason: "Enter a number, for example 3.",
            },
          ],
          summary: arg.summary,
          canUndo: false,
        });
        h.dispatch({
          type: "sheetSnapshot",
          ...JSON.parse(arg.snapshotJson),
        });
      },
      { snapshotJson: JSON.stringify(fixtureSnapshot()), summary },
    );
    await expect(page.locator("[data-sheet-summary]")).toContainText(
      "1 invalid value reverted",
    );
    await expect(page.locator(".sheet-cell-error")).toContainText(
      "Enter a number",
    );
    await waitForModel(page);
    await expect(
      page.getByLabel("Priority for Alpha", { exact: true }),
    ).toHaveValue("1");
  });

  test("conflict summary includes a plain-word reload action (AC-014/AC-016)", async ({
    page,
  }) => {
    await gotoSheet(page);
    await waitForModel(page);
    await page.evaluate(() => (window as any).sheetHarness.reset());
    await clickCell(page, 2, 2);
    await page.evaluate(() => {
      const h = (window as any).sheetHarness;
      h.dispatch({
        type: "sheetApplyResult",
        results: [
          {
            notePath: "notes/alpha.md",
            key: "status",
            ok: false,
            conflict: true,
            reason:
              "This note changed on disk after the sheet loaded. Nothing was written; reload the sheet and try again.",
          },
        ],
        summary: {
          notesChanged: 0,
          cellsUpdated: 0,
          invalidValuesReverted: 0,
          conflictsStopped: 1,
          errors: 0,
          message:
            "0 notes changed, 0 cells updated, 0 invalid values reverted, 1 conflict stopped, 0 errors.",
        },
        canUndo: false,
      });
    });
    await expect(page.locator("[data-sheet-summary]")).toContainText(
      "1 conflict stopped",
    );
    await expect(
      page.locator("[data-sheet-summary] button", { hasText: "Reload sheet" }),
    ).toBeVisible();
  });

  test("undo sends sheetUndo and export posts a labelled snapshot without writing (AC-011/AC-015)", async ({
    page,
  }) => {
    await gotoSheet(page);
    await waitForModel(page);
    await page.evaluate(() => (window as any).sheetHarness.reset());

    await page.locator("button", { hasText: "Export snapshot" }).click();
    const exported = await page.evaluate(() => (window as any).__lastExport);
    expect(exported.type).toBe("sheetExportSnapshot");
    expect(exported.filename).toMatch(
      /^flow-sheet-snapshot-\d{4}-\d{2}-\d{2}\.csv$/,
    );
    expect(exported.csv.split(/\r?\n/)[0]).toMatch(/not the source of truth/i);

    await page.evaluate(() => {
      const h = (window as any).sheetHarness;
      h.dispatch({
        type: "sheetApplyResult",
        results: [{ notePath: "notes/alpha.md", key: "status", ok: true }],
        summary: {
          notesChanged: 1,
          cellsUpdated: 1,
          invalidValuesReverted: 0,
          conflictsStopped: 0,
          errors: 0,
          message:
            "1 note changed, 1 cell updated, 0 invalid values reverted, 0 conflicts stopped, 0 errors.",
        },
        canUndo: true,
      });
    });
    await page.locator("button", { hasText: "Undo" }).click();
    const undo = await page.evaluate(() => (window as any).__lastUndo);
    expect(undo.type).toBe("sheetUndo");
    const messages = await page.evaluate(() =>
      (window as any).sheetHarness.getMessages().map((m: any) => m.type),
    );
    expect(messages).not.toContain("sheetApply");
  });
});

test.describe("Flow Sheets — polish, accessibility, themes and performance", () => {
  test("light and dark themes keep shared chrome, model styling and CF cues (AC-009/AC-017)", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await gotoSheet(page, { theme: "light" });
    await waitForModel(page);
    const light = await page.evaluate(() => ({
      theme: document.documentElement.getAttribute("data-theme"),
      bg: getComputedStyle(document.documentElement)
        .getPropertyValue("--color-bg")
        .trim(),
      cf: (window as any).sheetHarness
        .getModel()
        .getConditionalFormattingList(0).length,
      blockedFill: (window as any).sheetHarness.getModel().getCellStyle(0, 2, 2)
        .style.fill.color,
      statusbar: !!document.querySelector(".flow-statusbar .flow-status-theme"),
    }));
    expect(light.theme).toBe("light");
    expect(light.cf).toBe(4);
    expect(light.blockedFill).toBeTruthy();
    expect(light.statusbar).toBe(true);
    await context.close();

    const darkContext = await browser.newContext();
    const darkPage = await darkContext.newPage();
    await gotoSheet(darkPage, { theme: "dark" });
    await waitForModel(darkPage);
    const dark = await darkPage.evaluate(() => ({
      theme: document.documentElement.getAttribute("data-theme"),
      bg: getComputedStyle(document.documentElement)
        .getPropertyValue("--color-bg")
        .trim(),
      cf: (window as any).sheetHarness
        .getModel()
        .getConditionalFormattingList(0).length,
      blockedFill: (window as any).sheetHarness.getModel().getCellStyle(0, 2, 2)
        .style.fill.color,
      statusbar: !!document.querySelector(".flow-statusbar"),
    }));
    expect(dark.theme).toBe("dark");
    expect(dark.cf).toBe(4);
    expect(dark.blockedFill).toBeTruthy();
    expect(dark.statusbar).toBe(true);
    expect(dark.bg).not.toBe(light.bg);
    await darkContext.close();
  });

  test("keyboard reachability, accessible names, focus and narrow split layout (AC-017)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 420, height: 800 });
    await gotoSheet(page);
    await waitForModel(page);

    for (const label of [
      "Team",
      "Mine",
      "Needs my decision",
      "Blocked",
      "Due this week",
      "Unassigned",
    ]) {
      await expect(
        page.getByRole("button", { name: label, exact: true }),
      ).toBeVisible();
    }
    await expect(
      page.getByRole("button", { name: "Export snapshot" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
    await expect(page.getByLabel("Sort by")).toBeVisible();
    await expect(page.locator(".sheet-panel-body")).toBeVisible();

    // Keyboard focus lands on a preset with a visible focus ring.
    await page.locator(".sheet-presets button", { hasText: "Team" }).focus();
    await page.keyboard.press("Tab");
    const focus = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el) return null;
      const style = getComputedStyle(el);
      return {
        text: el.textContent?.trim(),
        tag: el.tagName,
        outlineStyle: style.outlineStyle,
        outlineWidth: style.outlineWidth,
      };
    });
    expect(focus?.tag).toBe("BUTTON");
    expect(focus?.outlineStyle).not.toBe("none");

    await clickCell(page, 2, 2);
    const select = page.getByLabel("Status for Alpha", { exact: true });
    await expect(select).toBeVisible();
    await select.focus();
    await expect(select).toBeFocused();
    const editorBox = await page
      .locator("[data-sheet-cell-editor]")
      .boundingBox();
    expect(editorBox?.x ?? 0).toBeGreaterThanOrEqual(0);
    expect((editorBox?.x ?? 0) + (editorBox?.width ?? 0)).toBeLessThanOrEqual(
      430,
    );

    await page.locator(".sheet-presets button", { hasText: "Blocked" }).focus();
    await page.keyboard.press("Enter");
    await expect(
      page.locator(".sheet-presets button", { hasText: "Blocked" }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".sheet-panel-body")).toHaveAttribute(
      "data-sheet-row-count",
      "1",
    );

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(2);

    await page.locator("[data-slot='help'] button").click();
    await expect(page.locator("dialog.ui-dialog")).toContainText(
      "Notes and their frontmatter remain the source of truth",
    );
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog.ui-dialog")).toHaveCount(0);
  });

  test("loads and generates 10,000 notes within budget (AC-006)", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const start = Date.now();
    await gotoSheet(page, {
      snapshot: null,
      syntheticCount: 10_000,
      theme: "light",
    });
    await waitForModel(page);
    const wallMs = Date.now() - start;
    const info = await page.evaluate(() => {
      const h = (window as any).sheetHarness;
      const m = h.getModel();
      return {
        buildMs: h.getBuildMs(),
        rowCount: document
          .querySelector("[data-sheet-grid]")
          ?.getAttribute("data-sheet-row-count"),
        lastTitle: m.getCellContent(0, 10001, 1),
        headers: [1, 2, 3, 4, 5, 6, 7].map((c: number) =>
          m.getCellContent(0, 1, c),
        ),
        writes: h
          .getMessages()
          .map((msg: any) => msg.type)
          .filter((t: string) => t.startsWith("sheetApply")),
      };
    });
    expect(info.rowCount).toBe("10000");
    expect(info.lastTitle).toMatch(/^Note \d+$/);
    expect(info.headers).toEqual([
      "Title",
      "Status",
      "Priority",
      "Due",
      "Owner",
      "Blocked by",
      "Links",
    ]);
    expect(info.writes).toEqual([]);
    expect(info.buildMs).toBeLessThan(5000);
    expect(wallMs).toBeLessThan(15000);
  });
});
