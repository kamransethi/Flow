/**
 * LeftPanel.tsx — the one scrolling column of Flow Home (spec 242): fixed
 * section order, header/overflow, share, attention, get started, continue,
 * this note, create and collapsed workspace health. State comes whole from
 * the host snapshot; clicks post action ids.
 */

import { useEffect, useState } from "react";
import { MessageType } from "../../shared/messageTypes";
import { Button } from "../components/Button";
import { Icon } from "../components/Icon";
import { IconButton } from "../components/IconButton";
import { MenuButton } from "../components/Menu";
import type {
  HomeLeftPanel,
  HomeShareModel,
} from "../../shared/payloads/homePayloads";
import { dismissGetStarted, runAction } from "./homeActions";
import { HomeSection, ToneDot } from "./HomeSection";
import { COMPACT_LIMIT, NoteRefList } from "./NoteLists";
import { ShareCard } from "./ShareCard";

const VISIBLE_ATTENTION = 3;

function scrollToSection(section: string): void {
  const el = document.getElementById(`section-${section}`);
  if (!el) return;
  if (el instanceof HTMLDetailsElement) el.open = true;
  el.scrollIntoView?.({ block: "start" });
}

function StateLine({ state }: { state: NonNullable<HomeLeftPanel["state"]> }) {
  return (
    <div className="home-state" data-kind={state.kind} role="status">
      <span className="home-state-text">{state.text}</span>
      {state.actionId && state.actionLabel ? (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => runAction(state.actionId ?? "")}
        >
          {state.actionLabel}
        </Button>
      ) : null}
    </div>
  );
}

function GetStarted({
  getStarted,
}: {
  getStarted: NonNullable<HomeLeftPanel["getStarted"]>;
}) {
  const total = getStarted.steps.length;
  return (
    <HomeSection
      id="section-get-started"
      title={`Get started · ${getStarted.done} of ${total}`}
      trailing={
        <Button variant="ghost" size="sm" onClick={dismissGetStarted}>
          Dismiss
        </Button>
      }
    >
      <ul className="home-list">
        {getStarted.steps.map((step) => (
          <li key={step.id} className="home-step" data-done={step.done}>
            <Icon
              name={step.done ? "check" : "circle-large-outline"}
              size={14}
            />
            <span className="home-step-label">{step.label}</span>
            {!step.done && step.action ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => runAction(step.action?.actionId ?? "")}
              >
                {step.action.label}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </HomeSection>
  );
}

function Attention({ left }: { left: HomeLeftPanel }) {
  const [all, setAll] = useState(false);
  if (left.attention.length === 0) return null;
  const shown = all
    ? left.attention
    : left.attention.slice(0, VISIBLE_ATTENTION);
  return (
    <HomeSection id="section-attention" title="Needs attention">
      <ul className="home-list">
        {shown.map((item) => (
          <li key={item.id} className="home-attention-item">
            <span className="home-attention-text">{item.problem}</span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => runAction(item.actionId)}
            >
              {item.actionLabel}
            </Button>
          </li>
        ))}
      </ul>
      {left.attentionTotal > VISIBLE_ATTENTION && !all ? (
        <Button variant="ghost" size="sm" onClick={() => setAll(true)}>
          {`View all ${left.attentionTotal}`}
        </Button>
      ) : null}
    </HomeSection>
  );
}

function ThisNote({ left }: { left: HomeLeftPanel }) {
  const note = left.thisNote;
  if (!note) return null;
  return (
    <HomeSection id="section-note" title="This note">
      <p className="home-this-title">{note.title}</p>
      <div className="home-this-group">
        <h4 className="home-sub-label">{`Linked from ${note.linkedFrom.length}`}</h4>
        <NoteRefList notes={note.linkedFrom} limit={COMPACT_LIMIT} />
      </div>
      <div className="home-this-group">
        <h4 className="home-sub-label">{`Links to ${note.linksTo.length}`}</h4>
        <NoteRefList
          notes={note.linksTo}
          limit={COMPACT_LIMIT}
          empty="No outgoing links"
        />
      </div>
      <div className="home-actions-row">
        {note.showInGraphActionId ? (
          <Button
            variant="ghost"
            size="sm"
            iconStart="target"
            onClick={() => runAction(note.showInGraphActionId ?? "")}
          >
            Show in graph
          </Button>
        ) : (
          <span />
        )}
        <Button
          variant="ghost"
          size="sm"
          iconEnd="link-external"
          onClick={() => runAction(note.openGraphActionId)}
        >
          Open full graph
        </Button>
      </div>
    </HomeSection>
  );
}

function Health({ left }: { left: HomeLeftPanel }) {
  const health = left.health;
  if (!health) return null;
  return (
    <details id="section-health" className="home-health">
      <summary className="home-health-summary">Workspace health</summary>
      <div className="home-health-body">
        {health.totals ? (
          <dl className="home-stats">
            <div>
              <dd>{health.totals.notes}</dd>
              <dt>notes</dt>
            </div>
            <div>
              <dd>{health.totals.links}</dd>
              <dt>links</dt>
            </div>
            <div>
              <dd>{health.totals.orphans}</dd>
              <dt>orphans</dt>
            </div>
          </dl>
        ) : (
          <p className="home-muted">The index is not ready yet.</p>
        )}
        {health.rows.map((row) => (
          <div key={row.id} className="home-conn" title={row.tooltip}>
            <ToneDot tone={row.tone} />
            <span className="home-conn-name">{row.label}</span>
            {row.description ? (
              <span className="home-conn-state">{row.description}</span>
            ) : null}
          </div>
        ))}
        <div className="home-actions-row">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => runAction(health.quickScanActionId)}
          >
            Quick scan
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => runAction(health.rebuildActionId)}
          >
            Rebuild
          </Button>
        </div>
      </div>
    </details>
  );
}

export function LeftPanel({
  left,
  share,
}: {
  left: HomeLeftPanel;
  share: HomeShareModel | null;
}) {
  const [focus, setFocus] = useState<string | undefined>(undefined);

  useEffect(() => {
    const onMessage = (event: MessageEvent): void => {
      const message = event.data as {
        type?: string;
        section?: unknown;
      } | null;
      if (!message) return;
      if (
        message.type === MessageType.HOME_FOCUS_SECTION &&
        typeof message.section === "string"
      ) {
        setFocus(message.section);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    if (!focus) return;
    scrollToSection(focus);
    setFocus(undefined);
  }, [focus]);

  return (
    <div id="section-focus" className="home-left">
      <header className="home-header">
        <span className="home-brand">Flow</span>
        <div className="home-header-actions">
          <IconButton
            icon="add"
            label="New note"
            size="sm"
            onClick={() => runAction(left.header.newNoteActionId)}
          />
          <MenuButton
            label="More actions"
            items={left.header.overflow.map((a) => ({
              type: "item" as const,
              label: a.label,
              onSelect: () => runAction(a.actionId),
            }))}
          />
        </div>
      </header>

      {share ? (
        <button
          type="button"
          className="home-share-strip"
          data-kind={share.kind}
          data-tone={share.tone}
          onClick={() => scrollToSection("share")}
        >
          <ToneDot tone={share.tone} />
          <span className="home-share-strip-text">{share.statusText}</span>
        </button>
      ) : null}

      <div className="home-scroll">
        {left.state ? <StateLine state={left.state} /> : null}

        {share ? (
          <div id="section-share">
            <ShareCard share={share} />
          </div>
        ) : null}

        <Attention left={left} />

        {left.getStarted ? <GetStarted getStarted={left.getStarted} /> : null}

        {left.recent.length > 0 ? (
          <HomeSection id="section-continue" title="Continue">
            <NoteRefList notes={left.recent} limit={COMPACT_LIMIT} />
          </HomeSection>
        ) : null}

        <ThisNote left={left} />

        <HomeSection id="section-create" title="Create">
          <div className="home-create-row">
            <Button
              variant="secondary"
              size="sm"
              iconStart="add"
              onClick={() => runAction(left.create.newNoteActionId)}
            >
              New note
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => runAction(left.create.fromTemplateActionId)}
            >
              From template…
            </Button>
          </div>
        </HomeSection>

        <Health left={left} />
      </div>
    </div>
  );
}
