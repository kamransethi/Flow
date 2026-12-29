/**
 * WorkspaceTab.tsx — the Share card, "Needs attention" groups, recent notes,
 * the create row and the collapsed Workspace health (spec 160, US2; spec 162;
 * spec 237). Click targets are action ids from the host.
 */

import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { IconButton } from "../components/IconButton";
import type {
  HomeShareModel,
  HomeWorkspaceModel,
} from "../../shared/payloads/homePayloads";
import { AttentionGroup } from "./AttentionGroup";
import { pickScope, runAction } from "./homeActions";
import { HomeSection, ToneDot } from "./HomeSection";
import { LIST_LIMIT, NoteRefList } from "./NoteLists";
import { ShareCard } from "./ShareCard";

export interface WorkspaceTabProps {
  workspace: HomeWorkspaceModel | null;
  share: HomeShareModel | null;
  openGraphActionId: string;
}

const GROUP_ORDER = ["broken", "ambiguous", "orphan", "placeholder"] as const;

export function WorkspaceTab({
  workspace,
  share,
  openGraphActionId,
}: WorkspaceTabProps) {
  if (!workspace) {
    return (
      <EmptyState
        icon="folder-opened"
        title="Open a folder"
        description="Flow reads the notes in your workspace folder. Open one to see the knowledge graph and link problems."
      />
    );
  }
  const { totals, newFromTemplateActionId } = workspace;
  const groups = GROUP_ORDER.flatMap((kind) =>
    workspace.groups.filter((g) => g.kind === kind && g.count > 0),
  );
  return (
    <div className="home-stack">
      {share ? <ShareCard share={share} /> : null}

      <HomeSection
        title={`Needs attention · ${workspace.attentionCount}`}
        trailing={
          <>
            <Button
              variant="ghost"
              size="sm"
              iconEnd="chevron-down"
              aria-label={`Scope: ${workspace.scopeLabel}. Change scope`}
              onClick={pickScope}
            >
              {workspace.scopeLabel}
            </Button>
            <IconButton
              icon="refresh"
              label="Re-scan links"
              size="sm"
              onClick={() => runAction(workspace.rescanActionId)}
            />
          </>
        }
      >
        {groups.length === 0 ? (
          <EmptyState
            icon="check"
            title="No link problems"
            description="Every link in this scope points to a note."
          />
        ) : (
          groups.map((g) => <AttentionGroup key={g.kind} group={g} />)
        )}
      </HomeSection>

      {workspace.recent.length > 0 ? (
        <HomeSection title="Recent">
          <NoteRefList notes={workspace.recent.slice(0, LIST_LIMIT)} />
        </HomeSection>
      ) : null}

      {newFromTemplateActionId ? (
        <HomeSection title="Create">
          <Button
            variant="ghost"
            size="sm"
            iconStart="add"
            onClick={() => runAction(newFromTemplateActionId)}
          >
            New note from template…
          </Button>
        </HomeSection>
      ) : null}

      <details className="home-health">
        <summary className="home-health-summary">Workspace health</summary>
        <div className="home-health-body">
          <HomeSection
            title="Knowledge graph"
            trailing={
              <Button
                variant="ghost"
                size="sm"
                iconEnd="link-external"
                onClick={() => runAction(openGraphActionId)}
              >
                Open full graph
              </Button>
            }
          >
            {totals ? (
              <dl className="home-stats">
                <div>
                  <dd>{totals.notes}</dd>
                  <dt>notes</dt>
                </div>
                <div>
                  <dd>{totals.links}</dd>
                  <dt>links</dt>
                </div>
                <div>
                  <dd>{totals.orphans}</dd>
                  <dt>orphans</dt>
                </div>
              </dl>
            ) : (
              <p className="home-muted">The index is not ready yet.</p>
            )}
          </HomeSection>

          <HomeSection title="Index">
            {workspace.index.rows.map((row) => (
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
                onClick={() => runAction(workspace.index.quickScanActionId)}
              >
                Quick scan
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => runAction(workspace.index.rebuildActionId)}
              >
                Rebuild
              </Button>
            </div>
          </HomeSection>
        </div>
      </details>
    </div>
  );
}
