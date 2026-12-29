/**
 * FlowHomeApp.tsx — the Flow Home sidebar webview (spec 160): header, four
 * tabs (Note, Workspace, Skills, Setup) and a footer slot. State comes whole from the
 * host (`HOME_SNAPSHOT`); the webview only renders and posts action ids.
 */

import { useEffect, useState } from "react";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import { IconButton } from "../components/IconButton";
import { Tabs, type TabItem } from "../components/Tabs";
import { MessageType } from "../../shared/messageTypes";
import {
  isHomeTab,
  type HomeSnapshot,
  type HomeTab,
} from "../../shared/payloads/homePayloads";
import { runAction, setTab } from "./homeActions";
import { HomeFooter } from "./HomeFooter";
import { ToneDot } from "./HomeSection";
import { NoteTab } from "./NoteTab";
import { SetupTab } from "./SetupTab";
import { SkillsTab } from "./SkillsTab";
import { WorkspaceTab } from "./WorkspaceTab";

function CountBadge({ count, tone }: { count: number; tone: "hot" | "plain" }) {
  if (count <= 0) return null;
  return (
    <span className="home-tab-badge" data-tone={tone}>
      {count}
    </span>
  );
}

function tabItems(snapshot: HomeSnapshot): TabItem[] {
  const { badges } = snapshot;
  return [
    {
      value: "note",
      label: "Note",
      badge: <CountBadge count={badges.note} tone="hot" />,
    },
    {
      value: "workspace",
      label: "Workspace",
      badge: <CountBadge count={badges.workspace} tone="hot" />,
    },
    {
      value: "skills",
      label: "Skills",
      badge: badges.skillsDot ? (
        <span
          className="home-tab-dot"
          role="img"
          aria-label="Updates or problems"
        />
      ) : undefined,
    },
    {
      value: "setup",
      label: "Setup",
      badge: badges.setupDot ? (
        <span
          className="home-tab-dot"
          role="img"
          aria-label="Needs attention"
        />
      ) : undefined,
    },
  ];
}

function TabBody({ snapshot, tab }: { snapshot: HomeSnapshot; tab: HomeTab }) {
  if (tab === "note") {
    return (
      <NoteTab note={snapshot.note} recent={snapshot.workspace?.recent ?? []} />
    );
  }
  if (tab === "workspace") {
    return (
      <WorkspaceTab
        workspace={snapshot.workspace}
        share={snapshot.share}
        openGraphActionId={snapshot.note.openGraphActionId}
      />
    );
  }
  if (tab === "skills") return <SkillsTab skills={snapshot.skills} />;
  return (
    <SetupTab
      setup={snapshot.setup}
      settingsActionId={snapshot.settingsActionId}
      showLogActionId={snapshot.showLogActionId}
    />
  );
}

export function FlowHomeApp() {
  const [snapshot, setSnapshot] = useState<HomeSnapshot | null>(null);
  const [tab, setTabState] = useState<HomeTab>("note");

  useEffect(() => {
    const onMessage = (event: MessageEvent): void => {
      const message = event.data as {
        type?: string;
        snapshot?: HomeSnapshot;
        tab?: unknown;
      } | null;
      if (!message) return;
      if (message.type === MessageType.HOME_SNAPSHOT && message.snapshot) {
        setSnapshot(message.snapshot);
        setTabState(message.snapshot.tab);
      } else if (
        message.type === MessageType.HOME_SELECT_TAB &&
        isHomeTab(message.tab)
      ) {
        setTabState(message.tab);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  if (!snapshot) {
    return (
      <div className="home-app">
        <EmptyState icon="loading" title="Loading Flow" />
      </div>
    );
  }

  const choose = (value: string): void => {
    if (!isHomeTab(value)) return;
    setTabState(value);
    setTab(value);
  };

  return (
    <div className="home-app">
      <header className="home-header">
        <span className="home-brand">Flow</span>
        <button
          type="button"
          className="home-search"
          aria-label="Search notes"
          title="Search notes"
          onClick={() => runAction(snapshot.searchActionId)}
        >
          <Icon name="search" size={14} />
          <span className="home-search-text">Notes, tags, properties…</span>
        </button>
        <IconButton
          icon="settings-gear"
          label="Flow settings"
          size="sm"
          onClick={() => runAction(snapshot.settingsActionId)}
        />
      </header>
      {snapshot.share ? (
        <button
          type="button"
          className="home-share-strip"
          data-kind={snapshot.share.kind}
          data-tone={snapshot.share.tone}
          onClick={() => choose("workspace")}
        >
          <ToneDot tone={snapshot.share.tone} />
          <span className="home-share-strip-text">
            {snapshot.share.statusText}
          </span>
        </button>
      ) : null}
      <Tabs
        label="Flow Home"
        size="sm"
        tabs={tabItems(snapshot)}
        value={tab}
        onChange={choose}
        className="home-tabs"
      >
        <div className="home-body">
          <TabBody snapshot={snapshot} tab={tab} />
        </div>
      </Tabs>
      <footer className="home-footer">
        <HomeFooter
          footer={snapshot.footer}
          onOpenSetup={() => choose("setup")}
        />
      </footer>
    </div>
  );
}
