/** @jest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { installDialogPolyfill } from "../../helpers/dialogPolyfill";
import { MessageType } from "../../../shared/messageTypes";
import type { SkillsSnapshot } from "../../../shared/skillsLibrary";
import { SkillsLibraryApp } from "../../../webview/skills-panel/SkillsLibraryApp";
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
  snapshot({ skills: [makeSkill({ name: "tracker" })] });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.querySelectorAll("dialog").forEach((d) => d.remove());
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

const buttons = (scope: ParentNode = document): HTMLButtonElement[] =>
  Array.from(scope.querySelectorAll("button"));
const openDialog = (): HTMLDialogElement | null =>
  document.querySelector("dialog[open]");
const sent = (type: string): Posted[] => posted.filter((m) => m.type === type);

function click(label: string, scope: ParentNode = document): void {
  const button = buttons(scope).find((b) => b.textContent?.trim() === label);
  if (!button) throw new Error(`No button "${label}"`);
  act(() => button.click());
}

function typeInto(input: HTMLInputElement, value: string): void {
  const setValue = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!;
  act(() => {
    setValue.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

const primary = (): HTMLButtonElement =>
  buttons(openDialog()!).find((b) => b.textContent?.trim() === "Add source")!;
const repoInput = (): HTMLInputElement =>
  openDialog()!.querySelector<HTMLInputElement>("input")!;

describe("Add skill source dialog", () => {
  it("opens from the toolbar button with its fields", () => {
    click("Add source", container);
    const dialog = openDialog()!;
    expect(dialog.querySelector(".ui-dialog-title")?.textContent).toBe(
      "Add skill source",
    );
    const labels = Array.from(dialog.querySelectorAll("label")).map((l) =>
      l.textContent?.replace("*", "").trim(),
    );
    expect(labels).toEqual(
      expect.arrayContaining([
        "Repository",
        "Skills folder",
        "Branch",
        "Host",
        "Save for",
      ]),
    );
    expect(primary().disabled).toBe(true);
  });

  it("opens when the host asks", () => {
    host(MessageType.SKILLS_OPEN_ADD_SOURCE, {});
    expect(openDialog()).not.toBeNull();
  });

  it("rejects a malformed repository and keeps Add source disabled", () => {
    click("Add source", container);
    typeInto(repoInput(), "not a repo");
    expect(primary().disabled).toBe(true);
    expect(openDialog()!.textContent).toContain("Use owner/repo.");
  });

  it("posts the parsed spec and level, and stays open on a host error", async () => {
    click("Add source", container);
    typeInto(
      repoInput(),
      "https://ghe.example.com/team/skills/tree/dev/agents",
    );
    expect(primary().disabled).toBe(false);
    act(() => primary().click());
    await flush();
    const [msg] = sent(MessageType.SKILLS_ADD_SOURCE);
    expect(msg).toMatchObject({
      spec: "ghe.example.com/team/skills/agents#dev",
      scope: "workspace",
    });
    host(MessageType.SKILLS_OP_RESULT, {
      requestId: msg.requestId,
      ok: false,
      message:
        "Can't find team/skills on ghe.example.com, or you don't have access.",
    });
    await flush();
    expect(openDialog()).not.toBeNull();
    expect(openDialog()!.textContent).toContain("Can't find team/skills");
  });

  it("closes and selects the new source when the host accepts it", async () => {
    click("Add source", container);
    typeInto(repoInput(), "acme/agent-skills");
    act(() => primary().click());
    await flush();
    const [msg] = sent(MessageType.SKILLS_ADD_SOURCE);
    host(MessageType.SKILLS_OP_RESULT, {
      requestId: msg.requestId,
      ok: true,
      message: "Added acme/agent-skills: 2 skills",
      sourceId: "hub",
    });
    await flush();
    expect(openDialog()).toBeNull();
    expect(
      container.querySelector<HTMLSelectElement>('select[aria-label="Source"]')
        ?.value,
    ).toBe("hub");
  });
});

describe("Manage sources dialog", () => {
  it("lists removable sources with a red Remove that posts the id", () => {
    snapshot({
      sources: [
        {
          id: "custom:github.com/acme/agent-skills/skills",
          label: "acme/agent-skills",
          status: "ok",
          count: 2,
          repoUrl: "https://github.com/acme/agent-skills",
          host: "github.com",
          origin: "user",
          removable: true,
        },
      ],
      skills: [makeSkill({ name: "tracker" })],
    });
    const select = container.querySelector<HTMLSelectElement>(
      'select[aria-label="Source"]',
    )!;
    expect(Array.from(select.options).at(-1)?.textContent).toBe(
      "Manage sources…",
    );
    act(() => {
      select.value = select.options[select.options.length - 1].value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const remove = buttons(openDialog()!).find(
      (b) => b.textContent?.trim() === "Remove",
    )!;
    expect(remove.className).toMatch(/danger/);
    act(() => remove.click());
    expect(sent(MessageType.SKILLS_REMOVE_SOURCE)[0]).toMatchObject({
      sourceId: "custom:github.com/acme/agent-skills/skills",
    });
  });
});
