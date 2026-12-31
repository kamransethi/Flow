/**
 * FlowHomeApp.tsx — the Flow Home sidebar webview (spec 160, stewardship
 * cockpit slice 1 Spec 267). State comes whole from the host (`HOME_SNAPSHOT`);
 * the webview only renders, filters the Docs sheet and posts action ids or
 * status edits.
 */

import { useEffect, useState } from "react";
import { EmptyState } from "../components/EmptyState";
import { MessageType } from "../../shared/messageTypes";
import type {
  HomeSnapshot,
  HomeStatusResult,
} from "../../shared/payloads/homePayloads";
import { LeftPanel } from "./LeftPanel";

export function FlowHomeApp() {
  const [snapshot, setSnapshot] = useState<HomeSnapshot | null>(null);
  const [statusResult, setStatusResult] = useState<HomeStatusResult | null>(
    null,
  );
  const [focus, setFocus] = useState<{ section: string; seq: number } | null>(
    null,
  );

  useEffect(() => {
    const onMessage = (event: MessageEvent): void => {
      const message = event.data as {
        type?: string;
        snapshot?: HomeSnapshot;
        section?: unknown;
        result?: HomeStatusResult;
        ok?: boolean;
        kind?: HomeStatusResult["kind"];
        message?: string;
        canUndo?: boolean;
        notePath?: string;
      } | null;
      if (!message) return;
      if (message.type === MessageType.HOME_SNAPSHOT && message.snapshot) {
        setSnapshot(message.snapshot);
      } else if (
        message.type === MessageType.HOME_FOCUS_SECTION &&
        typeof message.section === "string"
      ) {
        setFocus({ section: message.section, seq: Date.now() });
      } else if (message.type === MessageType.HOME_STATUS_RESULT) {
        const result: HomeStatusResult =
          message.result ??
          ({
            ok: message.ok === true,
            kind: message.kind ?? "error",
            message: message.message ?? "",
            canUndo: message.canUndo === true,
            ...(typeof message.notePath === "string"
              ? { notePath: message.notePath }
              : {}),
          } as HomeStatusResult);
        setStatusResult(result);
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
      <LeftPanel
        left={snapshot.left}
        share={snapshot.share}
        focus={focus}
        statusResult={statusResult}
      />
    </div>
  );
}
