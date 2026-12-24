/**
 * Index page sections (spec 165 part B): the knowledge graph's stats and
 * Rebuild, and the semantic index's status and actions. Each renders right
 * after its group on the Index page (`GroupDef.section`).
 */

import { MessageType } from "../../../../shared/messageTypes";
import {
  semanticModelLabel,
  semanticPhaseLabel,
  type SemanticIndexStatus,
} from "../../../../shared/semanticModel";
import { Button } from "../../../components/Button";
import { InlineError } from "../../../components/InlineError";
import { InlineProgress } from "../../../components/InlineProgress";
import { InlineStatus } from "../../../components/InlineStatus";
import { SettingRow } from "../../../components/SettingRow";
import {
  SectionHeading,
  SettingsGroup,
  SettingsSection,
} from "../SettingsControls";
import { confirmDestructive } from "../confirmDestructive";

type OnAction = (type: string, payload?: Record<string, unknown>) => void;

interface IndexSectionProps {
  settings: Record<string, unknown>;
  onAction: OnAction;
}

function StatRow({
  label,
  description,
  children,
}: {
  label: string;
  description: string;
  children: string;
}) {
  return (
    <SettingRow label={label} description={description} controlWidth="compact">
      <span className="ui-setting-readonly-value">{children}</span>
    </SettingRow>
  );
}

function RebuildRow({
  rebuilding,
  rebuildResult,
  onRebuild,
}: {
  rebuilding: boolean;
  rebuildResult: Record<string, unknown> | undefined;
  onRebuild: () => void;
}) {
  return (
    <SettingRow
      label="Rebuild index"
      description="Wipe and re-scan all workspace files from scratch."
    >
      <div className="ui-setting-row-control-line">
        <Button
          loading={rebuilding}
          onClick={onRebuild}
          aria-label="Rebuild index"
        >
          {rebuilding ? "Rebuilding\u2026" : "Rebuild"}
        </Button>
        {rebuildResult && !rebuilding && (
          <InlineStatus
            state={rebuildResult.error ? "error" : "saved"}
            message={
              rebuildResult.error
                ? `Error: ${rebuildResult.error}`
                : `Done \u2014 ${rebuildResult.docCount} files in ${rebuildResult.elapsedS}s`
            }
          />
        )}
      </div>
    </SettingRow>
  );
}

export function KnowledgeGraphStatsSection({
  settings,
  onAction,
}: IndexSectionProps) {
  const stats = settings._indexerStats as Record<string, unknown> | undefined;
  const error = settings._indexerError as string | null | undefined;
  const rebuilding = !!settings._indexerRebuilding;
  const rebuildResult = settings._indexerRebuildResult as
    Record<string, unknown> | undefined;

  const phase = stats?.phase as string | undefined;
  const phaseLabel =
    phase === "indexing"
      ? "Indexing\u2026"
      : phase === "ready"
        ? "Ready"
        : "Idle";

  return (
    <>
      <SettingsSection>
        <SectionHeading title="Index statistics" />
        <SettingsGroup>
          {error ? (
            <p className="ui-setting-empty">{error}</p>
          ) : !stats ? (
            <p className="ui-setting-empty">Loading stats&hellip;</p>
          ) : (
            <>
              <StatRow label="Status" description="Current indexer phase.">
                {phase === "indexing"
                  ? `${phaseLabel} (${stats.indexDone ?? 0} / ${stats.indexTotal ?? 0})`
                  : phaseLabel}
              </StatRow>
              <StatRow
                label="Files indexed"
                description="Total documents in the index."
              >
                {String(stats.docCount ?? 0)}
              </StatRow>
              <StatRow
                label="Tags found"
                description="Unique hashtags across all files."
              >
                {String(stats.tagCount ?? 0)}
              </StatRow>
              <StatRow
                label="Links"
                description="Total wikilinks and outgoing links."
              >
                {String(stats.linkCount ?? 0)}
              </StatRow>
              <StatRow
                label="Properties"
                description="Total frontmatter property entries."
              >
                {String(stats.propertyCount ?? 0)}
              </StatRow>
              <StatRow
                label="Database size"
                description="Index file size on disk."
              >
                {stats.dbSizeKb ? `${stats.dbSizeKb} KB` : "\u2014"}
              </StatRow>
            </>
          )}
        </SettingsGroup>
      </SettingsSection>
      <SettingsSection>
        <SectionHeading title="Maintenance" />
        <SettingsGroup>
          <RebuildRow
            rebuilding={rebuilding}
            rebuildResult={rebuildResult}
            onRebuild={() => onAction(MessageType.SETTINGS_INDEXER_REBUILD)}
          />
        </SettingsGroup>
      </SettingsSection>
    </>
  );
}

const MB = 1024 * 1024;

/** Megabytes with one decimal, e.g. "3.2". */
export function formatMegabytes(bytes: number): string {
  return (bytes / MB).toFixed(1);
}

/** Size on disk: KB below 1 MB, otherwise MB with one decimal. */
export function formatIndexSize(bytes: number): string {
  if (bytes < MB) return `${Math.max(0, Math.round(bytes / 1024))} KB`;
  return `${formatMegabytes(bytes)} MB`;
}

function percent(done: number, total: number): number | undefined {
  return total > 0 ? (done / total) * 100 : undefined;
}

function SemanticStatusRows({
  status,
  onRetry,
}: {
  status: SemanticIndexStatus;
  onRetry: () => void;
}) {
  if (status.phase === "off") {
    return <p className="ui-setting-empty">Semantic search is off.</p>;
  }
  if (status.phase === "error") {
    return (
      <InlineError
        message={status.error ?? "The semantic index could not be built."}
        onRetry={onRetry}
        retryLabel="Retry"
      />
    );
  }
  if (status.phase === "downloading") {
    const done = status.downloadedBytes ?? 0;
    const total = status.totalBytes ?? 0;
    const amount = total
      ? `${formatMegabytes(done)} / ${formatMegabytes(total)} MB`
      : `${formatMegabytes(done)} MB`;
    return (
      <SettingRow label="Status" description="Current semantic index phase.">
        <InlineProgress
          label={`${semanticPhaseLabel(status)}, ${amount}`}
          value={percent(done, total)}
        />
      </SettingRow>
    );
  }
  if (status.phase === "indexing") {
    const done = status.indexDone ?? 0;
    const total = status.indexTotal ?? 0;
    return (
      <SettingRow label="Status" description="Current semantic index phase.">
        <InlineProgress
          label={`${semanticPhaseLabel(status)}, ${done} / ${total} files`}
          value={percent(done, total)}
        />
      </SettingRow>
    );
  }
  return (
    <>
      <StatRow label="Status" description="Current semantic index phase.">
        {semanticPhaseLabel(status)}
      </StatRow>
      <StatRow label="Files" description="Files in the semantic index.">
        {String(status.files)}
      </StatRow>
      <StatRow label="Chunks" description="Embedded passages across all files.">
        {String(status.chunks)}
      </StatRow>
      <StatRow label="Model" description="Embedding model, run locally.">
        {semanticModelLabel(status.model)}
      </StatRow>
      <StatRow label="Index size" description="Vector index size on disk.">
        {formatIndexSize(status.sizeBytes)}
      </StatRow>
      <StatRow label="Last updated" description="Last completed index write.">
        {status.updatedAt
          ? new Date(status.updatedAt).toLocaleString()
          : "\u2014"}
      </StatRow>
    </>
  );
}

export function SemanticSearchSection({
  settings,
  onAction,
}: IndexSectionProps) {
  const status = settings._semanticStatus as SemanticIndexStatus | undefined;
  const rebuild = () => onAction(MessageType.SETTINGS_SEMANTIC_REBUILD);
  const deleteIndex = async () => {
    const ok = await confirmDestructive({
      title: "Delete the semantic index?",
      message: "Agents lose semantic search until it is rebuilt.",
      confirmLabel: "Delete index",
    });
    if (ok) onAction(MessageType.SETTINGS_SEMANTIC_DELETE);
  };
  const off = status?.phase === "off";
  const showDelete = !!status && (!off || status.files > 0);

  return (
    <SettingsSection id="settings-semantic-index">
      <SectionHeading title="Semantic index" />
      <SettingsGroup>
        {!status ? (
          <p className="ui-setting-empty">Loading status&hellip;</p>
        ) : (
          <SemanticStatusRows status={status} onRetry={rebuild} />
        )}
        {status && (
          <SettingRow
            label="Index actions"
            description="Rebuild re-embeds every file. Delete removes the index from disk."
            controlWidth="auto"
          >
            <div className="ui-setting-row-control-line">
              <Button
                variant="secondary"
                onClick={rebuild}
                disabled={off}
                disabledReason={
                  off ? "Turn on semantic search to rebuild." : undefined
                }
              >
                Rebuild
              </Button>
              <Button
                variant="ghost"
                onClick={() =>
                  onAction(MessageType.SETTINGS_SEMANTIC_OPEN_FOLDER)
                }
              >
                Open folder
              </Button>
              {showDelete && (
                <Button
                  variant="danger"
                  iconStart="trash"
                  onClick={() => void deleteIndex()}
                >
                  Delete index
                </Button>
              )}
            </div>
          </SettingRow>
        )}
      </SettingsGroup>
    </SettingsSection>
  );
}
