/** @jest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { installDialogPolyfill } from "../../helpers/dialogPolyfill";
import { MessageType } from "../../../shared/messageTypes";
import type {
  InstalledSkill,
  SkillsSnapshot,
} from "../../../shared/skillsLibrary";
import { SkillsLibraryApp } from "../../../webview/skills-panel/SkillsLibraryApp";
import { DEFAULT_SAVED_SKILL_FILTERS } from "../../../shared/skillsLibraryFilters";
import { makeSkill, makeSnapshot } from "./skillsFixtures";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

installDialogPolyfill();

type Posted = { type: string; [key: string]: unknown };
let posted: Posted[] = [];
let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  posted = [];
  (window as unknown as { vscode: unknown }).vscode = {
    postMessage: (m: Posted) => posted.push(m),
  };
  container = document.createElement("div");
  document.body.appendChild(container);
  act(() => {
    root = createRoot(container);
    root.render(<SkillsLibraryApp now={() => 1_000_000} />);
  });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  jest.useRealTimers();
});

function host(type: string, payload: object): void {
  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", { data: { type, ...payload } }),
    );
  });
}

function snapshot(overrides: Partial<SkillsSnapshot>): void {
  host(MessageType.SKILLS_SNAPSHOT, makeSnapshot(overrides));
}

function buttons(scope: ParentNode = document): HTMLButtonElement[] {
  return Array.from(scope.querySelectorAll("button"));
}

function click(label: string, scope: ParentNode = document): void {
  const button = buttons(scope).find(
    (b) =>
      b.textContent?.trim() === label || b.getAttribute("aria-label") === label,
  );
  if (!button) throw new Error(`No button "${label}"`);
  act(() => button.click());
}

function openDialog(): HTMLDialogElement | null {
  return document.querySelector("dialog[open]");
}

function sent(type: string): Posted[] {
  return posted.filter((m) => m.type === type);
}

function openCard(id: string): void {
  const card = container.querySelector<HTMLElement>(`[data-skill-id="${id}"]`);
  if (!card) throw new Error(`No card ${id}`);
  act(() => card.click());
}

describe("SkillsLibraryApp", () => {
  it("shows rail counts that include Uncategorized last", () => {
    snapshot({
      skills: [
        makeSkill({ name: "a", category: "IT & Security" }),
        makeSkill({ name: "b", category: "Uncategorized" }),
      ],
    });
    const rail = container.querySelector(".ui-side-nav.skills-rail")!;
    const top = Array.from(
      rail.querySelectorAll(".ui-side-nav-group:not([role]) button"),
    ).map((o) => o.getAttribute("aria-label"));
    expect(top).toEqual(["All skills, 2 skills", "Installed, 0 skills"]);
    const categories = Array.from(
      rail.querySelectorAll('[role="group"] button'),
    ).map((o) => o.getAttribute("aria-label"));
    expect(categories[0]).toBe("IT & Security, 1 skill");
    expect(categories[categories.length - 1]).toBe("Uncategorized, 1 skill");
    expect(rail.querySelector('[aria-current="page"]')!.textContent).toContain(
      "All skills",
    );
  });

  it("uses the Settings layout: header search, page intro, Installed in the rail", () => {
    snapshot({
      skills: [makeSkill({ name: "a", category: "IT & Security" })],
    });
    const header = container.querySelector(".ui-page-header")!;
    expect(header.querySelector("h1")!.textContent).toBe("Skills Library");
    expect(
      header.querySelector('[role="search"] input[aria-label="Search skills"]'),
    ).not.toBeNull();
    const intro = container.querySelector(".skills-main .ui-page-intro")!;
    expect(intro.querySelector("h2")!.textContent).toBe("All skills");
    expect(intro.textContent).toContain("1 skill · Production first");
    expect(container.querySelector('[role="switch"], .ui-switch')).toBeNull();

    click("Installed, 0 skills");
    expect(
      container.querySelector(".skills-main .ui-page-intro h2")!.textContent,
    ).toBe("Installed");
    expect(
      container.querySelector(".skills-main .ui-page-intro")!.textContent,
    ).toContain("0 installed · 0 updates");
    expect(
      container
        .querySelector('.skills-rail [aria-current="page"]')!
        .getAttribute("aria-label"),
    ).toBe("Installed, 0 skills");
    expect(container.querySelector("[role=grid]")).toBeNull();
    click("IT & Security, 1 skill");
    expect(container.querySelectorAll("[role=gridcell]")).toHaveLength(1);
    expect(
      container.querySelector(".skills-main .ui-page-intro h2")!.textContent,
    ).toBe("IT & Security");
  });

  it("filters the grid by search after the debounce", () => {
    jest.useFakeTimers();
    snapshot({
      skills: [makeSkill({ name: "tracker" }), makeSkill({ name: "wiki" })],
    });
    expect(container.querySelectorAll("[role=gridcell]")).toHaveLength(2);
    const input = container.querySelector<HTMLInputElement>(
      'input[aria-label="Search skills"]',
    )!;
    const setValue = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!;
    act(() => {
      setValue.call(input, "wik");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => jest.advanceTimersByTime(200));
    const cards = container.querySelectorAll("[role=gridcell]");
    expect(cards).toHaveLength(1);
    expect(cards[0].getAttribute("data-skill-id")).toBe("hub/wiki");
    expect(container.querySelector("[aria-live=polite]")?.textContent).toBe(
      "1 skill",
    );
  });

  describe("remembered filters (spec 162)", () => {
    const skills = [
      makeSkill({ name: "a", category: "IT & Security", risk: "low" }),
      makeSkill({ name: "b", category: "Development", risk: "high" }),
    ];
    const saved = (over: object) => ({
      ...DEFAULT_SAVED_SKILL_FILTERS,
      ...over,
    });

    it("applies the saved filters once, on the first snapshot", () => {
      snapshot({ skills, savedFilters: saved({ risk: "low" }) });
      expect(container.querySelectorAll("[role=gridcell]")).toHaveLength(1);
      expect(container.textContent).toContain("filters from last time");
      snapshot({ skills, savedFilters: saved({ risk: "high" }) });
      const cards = container.querySelectorAll("[role=gridcell]");
      expect(cards).toHaveLength(1);
      expect(cards[0].getAttribute("data-skill-id")).toBe("hub/a");
    });

    it("shows a stale source and category as All, without storing over them", () => {
      jest.useFakeTimers();
      snapshot({
        skills,
        savedFilters: saved({ source: "gone/repo", category: "Life Services" }),
      });
      expect(container.querySelectorAll("[role=gridcell]")).toHaveLength(2);
      act(() => jest.advanceTimersByTime(500));
      expect(sent(MessageType.SKILLS_SET_FILTERS)).toHaveLength(0);
    });

    it("posts the filters 300 ms after a change, without the query", () => {
      jest.useFakeTimers();
      snapshot({ skills });
      const option = container.querySelector<HTMLElement>(
        '.skills-rail [role="group"] button[aria-label^="IT & Security"]',
      )!;
      act(() => option.click());
      act(() => jest.advanceTimersByTime(299));
      expect(sent(MessageType.SKILLS_SET_FILTERS)).toHaveLength(0);
      act(() => jest.advanceTimersByTime(2));
      const msgs = sent(MessageType.SKILLS_SET_FILTERS);
      expect(msgs).toHaveLength(1);
      expect(msgs[0].filters).toEqual(saved({ category: "IT & Security" }));
    });

    it("Clear filters resets and stores the defaults", () => {
      jest.useFakeTimers();
      snapshot({
        skills,
        savedFilters: saved({ category: "IT & Security" }),
      });
      click("Clear filters");
      act(() => jest.advanceTimersByTime(400));
      const msgs = sent(MessageType.SKILLS_SET_FILTERS);
      expect(msgs).toHaveLength(1);
      expect(msgs[0].filters).toEqual(DEFAULT_SAVED_SKILL_FILTERS);
      expect(container.querySelectorAll("[role=gridcell]")).toHaveLength(2);
    });
  });

  it("shows GitHub sign-in guidance when signed out", () => {
    snapshot({ status: "signed-out" });
    expect(container.textContent).toContain(
      "Sign in to GitHub to browse skills",
    );
    expect(container.textContent).toContain("gh auth login");
  });

  it("adds to the workspace with Cancel before the primary", () => {
    snapshot({ skills: [makeSkill()] });
    openCard("hub/tracker");
    expect(sent(MessageType.SKILLS_DETAIL_REQUEST)[0]).toMatchObject({
      skillId: "hub/tracker",
    });
    click("Add to workspace");
    const dialog = openDialog()!;
    expect(dialog.textContent).toContain("Add tracker");
    const footer = buttons(dialog.querySelector(".ui-dialog-footer")!).map(
      (b) => b.textContent?.trim(),
    );
    expect(footer).toEqual(["Cancel", "Add skill"]);
    click("Add skill", dialog);
    expect(sent(MessageType.SKILLS_ADD)[0]).toMatchObject({
      skillId: "hub/tracker",
      ref: "main",
      replace: false,
      target: { kind: "workspace", workspaceUri: "file:///work/notes" },
    });
  });

  it("adds to the pre-ticked global folders", () => {
    snapshot({ skills: [makeSkill()] });
    openCard("hub/tracker");
    click("Add to workspace");
    const radio = openDialog()!.querySelector<HTMLInputElement>(
      'input[type=radio][value="global"]',
    )!;
    act(() => radio.click());
    click("Add skill", openDialog()!);
    expect(sent(MessageType.SKILLS_ADD)[0]).toMatchObject({
      target: { kind: "global", folderIds: ["opencode"] },
    });
  });

  it("confirms a high-risk skill before the Add dialog", () => {
    snapshot({ skills: [makeSkill({ risk: "high", allowedTools: "Bash" })] });
    openCard("hub/tracker");
    click("Add to workspace");
    expect(openDialog()!.textContent).toContain("Add a high-risk skill?");
    expect(openDialog()!.textContent).toContain("Bash");
    expect(sent(MessageType.SKILLS_ADD)).toHaveLength(0);
    click("Add skill", openDialog()!);
    expect(openDialog()!.textContent).toContain("Add tracker");
  });

  it("asks to replace a conflicting folder and resends with replace", () => {
    snapshot({ skills: [makeSkill()] });
    openCard("hub/tracker");
    click("Add to workspace");
    click("Add skill", openDialog()!);
    const first = sent(MessageType.SKILLS_ADD)[0];
    host(MessageType.SKILLS_OP_RESULT, {
      requestId: first.requestId,
      ok: false,
      message: "Folder exists",
      conflicts: [".opencode/skills/tracker/"],
    });
    const dialog = openDialog()!;
    expect(dialog.textContent).toContain("Replace existing folder?");
    const confirm = buttons(dialog).find(
      (b) => b.textContent === "Replace folder",
    )!;
    expect(confirm.className).toContain("ui-button-danger-solid");
    click("Replace folder", dialog);
    const adds = sent(MessageType.SKILLS_ADD);
    expect(adds).toHaveLength(2);
    expect(adds[1]).toMatchObject({ replace: true, skillId: "hub/tracker" });
    host(MessageType.SKILLS_OP_RESULT, {
      requestId: adds[1].requestId,
      ok: true,
      message: "Added",
    });
    expect(openDialog()).toBeNull();
  });

  it("shows the failure dialog with Show output for other errors", () => {
    snapshot({ skills: [makeSkill()] });
    openCard("hub/tracker");
    click("Add to workspace");
    click("Add skill", openDialog()!);
    host(MessageType.SKILLS_OP_RESULT, {
      requestId: sent(MessageType.SKILLS_ADD)[0].requestId,
      ok: false,
      message: "Downloaded 7 of 11 files, then the connection dropped.",
    });
    expect(openDialog()!.textContent).toContain("Couldn't add tracker");
    click("Show output", openDialog()!);
    expect(sent(MessageType.SKILLS_SHOW_OUTPUT)).toHaveLength(1);
  });

  it("removes a Flow-added skill after a destructive confirm", () => {
    const item: InstalledSkill = {
      id: "/w/.opencode/skills/tracker",
      name: "tracker",
      location: "workspace",
      folderLabel: ".opencode/skills",
      managedBy: "flow",
      skillId: "hub/tracker",
      version: "1.0.0",
      updateAvailable: null,
    };
    const cli: InstalledSkill = {
      ...item,
      id: "/home/.config/opencode/skills/logic",
      name: "logic",
      managedBy: "unknown",
    };
    snapshot({ skills: [makeSkill()], installed: [item, cli] });
    click("Installed, 2 skills");
    expect(container.textContent).toContain("Not managed by Flow");
    click("Remove tracker");
    const dialog = openDialog()!;
    expect(dialog.textContent).toContain("Remove tracker?");
    click("Remove skill", dialog);
    expect(sent(MessageType.SKILLS_REMOVE)[0]).toMatchObject({
      installedId: item.id,
    });
  });
});
