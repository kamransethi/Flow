/**
 * SetupTab.tsx — update banner, Get started, plugins, connections
 * and the settings/log links (spec 160, US3). Works without a folder.
 */

import { Button } from "../components/Button";
import type {
  HomeRow,
  HomeSetupModel,
} from "../../shared/payloads/homePayloads";
import { runAction } from "./homeActions";
import { HomeSection, ToneDot } from "./HomeSection";
import { GetStarted, Plugins, UpdateBanner } from "./SetupSections";

export interface SetupTabProps {
  setup: HomeSetupModel;
  settingsActionId: string;
  showLogActionId: string;
}

function Connection({ row }: { row: HomeRow }) {
  const body = (
    <>
      <ToneDot tone={row.tone} />
      <span className="home-conn-name">{row.label}</span>
      {row.description ? (
        <span className="home-conn-state">{row.description}</span>
      ) : null}
    </>
  );
  const name = row.description ? `${row.label}: ${row.description}` : row.label;
  if (!row.actionId) {
    return <div className="home-conn">{body}</div>;
  }
  const actionId = row.actionId;
  return (
    <button
      type="button"
      className="home-conn"
      title={row.tooltip}
      aria-label={name}
      onClick={() => runAction(actionId)}
    >
      {body}
    </button>
  );
}

export function SetupTab({
  setup,
  settingsActionId,
  showLogActionId,
}: SetupTabProps) {
  return (
    <div className="home-stack">
      {setup.update ? <UpdateBanner update={setup.update} /> : null}
      {setup.getStarted ? <GetStarted getStarted={setup.getStarted} /> : null}
      <Plugins setup={setup} />

      <HomeSection
        title="Connections"
        trailing={
          <Button
            variant="ghost"
            size="sm"
            iconEnd="link-external"
            onClick={() => runAction(settingsActionId)}
          >
            Settings
          </Button>
        }
      >
        <div className="home-conn-grid">
          {setup.connections.map((row) => (
            <Connection key={row.id} row={row} />
          ))}
        </div>
      </HomeSection>

      <div className="home-actions-row">
        <Button
          variant="ghost"
          size="sm"
          iconStart="output"
          onClick={() => runAction(showLogActionId)}
        >
          Show log
        </Button>
      </div>
    </div>
  );
}
