/**
 * FlowHomeApp.tsx — the Flow Home sidebar webview (spec 160, one-column
 * panel spec 242). State comes whole from the host (`HOME_SNAPSHOT`); the
 * webview only renders and posts action ids.
 */

import { useEffect, useState } from "react";
import { EmptyState } from "../components/EmptyState";
import { MessageType } from "../../shared/messageTypes";
import type { HomeSnapshot } from "../../shared/payloads/homePayloads";
import { LeftPanel } from "./LeftPanel";

export function FlowHomeApp() {
  const [snapshot, setSnapshot] = useState<HomeSnapshot | null>(null);
  const [focus, setFocus] = useState<{ section: string; seq: number } | null>(
    null,
  );

  useEffect(() => {
    const onMessage = (event: MessageEvent): void => {
      const message = event.data as {
        type?: string;
        snapshot?: HomeSnapshot;
        section?: unknown;
      } | null;
      if (!message) return;
      if (message.type === MessageType.HOME_SNAPSHOT && message.snapshot) {
        setSnapshot(message.snapshot);
      } else if (
        message.type === MessageType.HOME_FOCUS_SECTION &&
        typeof message.section === "string"
      ) {
        setFocus({ section: message.section, seq: Date.now() });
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

  return (
    <div className="home-app">
      <LeftPanel left={snapshot.left} share={snapshot.share} focus={focus} />
    </div>
  );
}
