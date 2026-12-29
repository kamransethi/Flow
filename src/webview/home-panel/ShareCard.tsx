/**
 * ShareCard.tsx — the Share card at the top of the column (spec 237, spec 242):
 * workspace name, changed files, Get latest / Save & share, arrivals and the
 * last-shared footer. Plain language only, no Git vocabulary.
 */

import { Button } from "../components/Button";
import { openGitSyncDialog } from "../core/gitSyncDialog";
import type {
  HomeShareFile,
  HomeShareModel,
} from "../../shared/payloads/homePayloads";
import { runAction } from "./homeActions";

const MARKERS: Record<HomeShareFile["state"], string> = {
  new: "New",
  edited: "Edited",
  deleted: "Deleted",
};

export function ShareCard({ share }: { share: HomeShareModel }) {
  const showActions =
    share.getLatestActionId !== undefined || share.saveActionId !== undefined;
  const save = (): void => {
    if (!share.saveActionId || !share.canShare) return;
    const actionId = share.saveActionId;
    openGitSyncDialog((commitMessage) => runAction(actionId, commitMessage), {
      title: "Save & share",
      fieldLabel: "What changed?",
      primary: "Save & share",
      defaultMessage: share.suggestedMessage,
    });
  };

  return (
    <section className="home-share-card" aria-label="Share">
      <div className="home-share-head">
        <span className="home-label">Share</span>
        <h3 className="home-share-workspace">{share.workspaceLabel}</h3>
      </div>

      {share.files.length > 0 ? (
        <ul className="home-share-files" aria-label="Changes to share">
          {share.files.map((file) => (
            <li key={file.path} className="home-share-item">
              <button
                type="button"
                className="home-share-file"
                title={file.path}
                onClick={() => runAction(file.actionId)}
              >
                <span
                  className="home-share-marker"
                  data-state={file.state}
                  aria-label={MARKERS[file.state]}
                >
                  {MARKERS[file.state]}
                </span>
                <span className="home-share-file-title">{file.title}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : share.kind === "upToDate" ? (
        <p className="home-muted">Everything here is shared.</p>
      ) : share.kind === "changes" ? (
        <p className="home-muted">Earlier changes are ready to share.</p>
      ) : null}

      {share.arrivals.length > 0 ? (
        <div className="home-share-arrivals" aria-label="Just arrived">
          <p className="home-label">Just arrived</p>
          <ul className="home-share-files">
            {share.arrivals.map((arrival) => (
              <li key={arrival.path} className="home-share-arrival">
                <span className="home-share-file-title" title={arrival.path}>
                  {arrival.title}
                </span>
                {arrival.by ? (
                  <span className="home-share-by">from {arrival.by}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {share.note ? (
        <p className="home-share-note" role="status">
          {share.note}
        </p>
      ) : null}

      {showActions ? (
        <div className="home-share-actions">
          <Button
            variant="secondary"
            size="sm"
            disabled={!share.canGetLatest}
            disabledReason={share.getDisabledReason}
            onClick={() => runAction(share.getLatestActionId ?? "")}
          >
            Get latest
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={!share.canShare}
            disabledReason={share.saveDisabledReason}
            onClick={save}
          >
            {`Save & share ${share.changesCount}`}
          </Button>
          {share.resolveActionId ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => runAction(share.resolveActionId ?? "")}
            >
              Resolve
            </Button>
          ) : null}
        </div>
      ) : null}

      {share.lastShared || share.historyActionId ? (
        <div className="home-share-foot">
          {share.lastShared ? (
            <span className="home-share-last">
              {`Last shared by ${share.lastShared.by} · ${share.lastShared.when}`}
            </span>
          ) : null}
          {share.historyActionId ? (
            <>
              {share.lastShared ? (
                <span className="home-share-dot" aria-hidden="true">
                  ·
                </span>
              ) : null}
              <button
                type="button"
                className="home-share-link"
                onClick={() => runAction(share.historyActionId ?? "")}
              >
                History
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
