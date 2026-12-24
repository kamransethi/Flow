/**
 * SetupSections.tsx — update banner, Get started and plugins of
 * the Setup tab (spec 160, US3). Every click is an action id from the host.
 */

import { Button } from "../components/Button";
import { Icon } from "../components/Icon";
import { InlineProgress } from "../components/InlineProgress";
import type { HomeSetupModel } from "../../shared/payloads/homePayloads";
import { dismissGetStarted, runAction } from "./homeActions";
import { HomeSection } from "./HomeSection";

export function UpdateBanner({
  update,
}: {
  update: NonNullable<HomeSetupModel["update"]>;
}) {
  return (
    <div className="home-update" role="status">
      <Icon name="cloud-download" size={14} />
      <span className="home-update-text">{`Flow ${update.version} is available`}</span>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => runAction(update.notesActionId)}
      >
        Release notes
      </Button>
      <Button
        variant="primary"
        size="sm"
        onClick={() => runAction(update.installActionId)}
      >
        Install
      </Button>
    </div>
  );
}

export function GetStarted({
  getStarted,
}: {
  getStarted: NonNullable<HomeSetupModel["getStarted"]>;
}) {
  const total = getStarted.steps.length;
  return (
    <HomeSection
      title="Get started"
      trailing={
        <Button variant="ghost" size="sm" onClick={dismissGetStarted}>
          Dismiss
        </Button>
      }
    >
      <div className="home-card">
        <InlineProgress
          label={`${getStarted.done} of ${total}`}
          value={total > 0 ? (getStarted.done / total) * 100 : 0}
        />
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
      </div>
    </HomeSection>
  );
}

/** Host rows with these ids are header commands, not plugins. */
export const PLUGIN_UPDATE_ALL_ID = "plugins.updateAll";
export const PLUGIN_REFRESH_ID = "plugins.refresh";

export function Plugins({ setup }: { setup: HomeSetupModel }) {
  const header = (id: string) =>
    setup.plugins.find((r) => r.id === id && r.actionId);
  const updateAll = header(PLUGIN_UPDATE_ALL_ID);
  const refresh = header(PLUGIN_REFRESH_ID);
  const rows = setup.plugins.filter(
    (r) => r.id !== PLUGIN_UPDATE_ALL_ID && r.id !== PLUGIN_REFRESH_ID,
  );
  return (
    <HomeSection
      title="Plugins"
      trailing={
        <>
          {updateAll ? (
            <Button
              variant="ghost"
              size="sm"
              iconStart="cloud-download"
              onClick={() => runAction(updateAll.actionId ?? "")}
            >
              Update all
            </Button>
          ) : null}
          {refresh ? (
            <Button
              variant="ghost"
              size="sm"
              iconStart="refresh"
              onClick={() => runAction(refresh.actionId ?? "")}
            >
              Refresh
            </Button>
          ) : null}
        </>
      }
    >
      {setup.pluginsEmpty || rows.length === 0 ? (
        <p className="home-muted">
          No plugins found. Add a plugin folder to the plugins directory, then
          choose Refresh.
        </p>
      ) : (
        <ul className="home-list">
          {rows.map((row) => (
            <li key={row.id} className="home-skill" title={row.tooltip}>
              <span className="home-skill-label">
                {row.label}
                {row.description ? (
                  <small className="home-muted">{row.description}</small>
                ) : null}
              </span>
              <span className="home-skill-actions">
                {(row.children ?? [])
                  .filter((c) => c.actionId)
                  .map((c) => (
                    <Button
                      key={c.id}
                      variant="secondary"
                      size="sm"
                      aria-label={`${c.label} ${row.label}`}
                      onClick={() => runAction(c.actionId ?? "")}
                    >
                      {c.label}
                    </Button>
                  ))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </HomeSection>
  );
}
