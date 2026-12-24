/**
 * SkillsTab.tsx — the bundled Flow skills, the installed skills summary, the
 * skill sources and the skills library link (spec 162). Every click is an
 * action id from the host.
 */

import { Button } from "../components/Button";
import { ToneStatus } from "../components/ToneStatus";
import type {
  HomeRow,
  HomeSkillsModel,
} from "../../shared/payloads/homePayloads";
import { ageText } from "../../shared/skillsLibrary";
import { runAction } from "./homeActions";
import { HomeSection, ToneDot } from "./HomeSection";

export interface SkillsTabProps {
  skills: HomeSkillsModel;
}

function FlowSkills({ skills }: SkillsTabProps) {
  return (
    <HomeSection title="Flow skills">
      <p className="home-muted">Teach your agent Flow's Markdown and decks</p>
      <ul className="home-list">
        {skills.skills.map((skill) => (
          <li key={skill.id} className="home-skill">
            <span className="home-skill-label">{skill.label}</span>
            {skill.state === "current" ? (
              <ToneStatus tone="success">Up to date</ToneStatus>
            ) : null}
            {skill.state === "outdated" ? (
              <ToneStatus tone="warning">Outdated</ToneStatus>
            ) : null}
            {skill.state === "n/a" ? (
              <span className="home-muted">Not available</span>
            ) : null}
            {skill.action ? (
              <Button
                variant="secondary"
                size="sm"
                aria-label={`${skill.action.label} ${skill.label}`}
                onClick={() => runAction(skill.action?.actionId ?? "")}
              >
                {skill.action.label}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </HomeSection>
  );
}

function LocationRow({
  title,
  count,
  label,
  actionId,
}: {
  title: string;
  count: number;
  label: string;
  actionId: string;
}) {
  return (
    <li className="home-li-item">
      <button
        type="button"
        className="home-li"
        aria-label={`${title}, ${count}${label ? `, ${label}` : ""}`}
        onClick={() => runAction(actionId)}
      >
        <span className="home-li-title">{title}</span>
        <span className="home-li-meta">
          {count}
          {label ? ` · ${label}` : ""}
        </span>
      </button>
    </li>
  );
}

function Installed({ skills }: SkillsTabProps) {
  const inst = skills.installed;
  return (
    <HomeSection
      title={`Installed · ${inst.total}`}
      trailing={
        inst.updateCount > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            iconStart="cloud-download"
            onClick={() => runAction(inst.updateAllActionId)}
          >
            {`Update all · ${inst.updateCount}`}
          </Button>
        ) : null
      }
    >
      {inst.total === 0 ? (
        <>
          <p className="home-muted">
            No skills installed yet. Browse the library to add one.
          </p>
          <div className="home-actions-row">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => runAction(skills.libraryActionId)}
            >
              Browse skills library
            </Button>
          </div>
        </>
      ) : (
        <ul className="home-list">
          <LocationRow title="This workspace" {...inst.workspace} />
          <LocationRow title="Global" {...inst.global} />
          {inst.updateLine ? (
            <li className="home-li-item">
              <button
                type="button"
                className="home-li"
                onClick={() => runAction(inst.updateActionId)}
              >
                <ToneDot tone="warn" />
                <span className="home-li-title">{inst.updateLine}</span>
              </button>
            </li>
          ) : null}
          {inst.checking ? (
            <li className="home-muted">Checking for updates…</li>
          ) : null}
          {inst.unmanaged > 0 ? (
            <li className="home-muted">{`${inst.unmanaged} not managed by Flow`}</li>
          ) : null}
        </ul>
      )}
    </HomeSection>
  );
}

function SourceRow({ source }: { source: HomeRow }) {
  return (
    <li className="home-skill" title={source.tooltip}>
      <ToneDot tone={source.tone} />
      <span className="home-skill-label">
        {source.label}
        {source.secondary ? (
          <span className="home-muted">{source.secondary}</span>
        ) : null}
      </span>
      {source.description ? (
        <span className="home-muted">{source.description}</span>
      ) : null}
      {source.children?.map((action) => (
        <Button
          key={action.id}
          variant={action.danger ? "danger" : "secondary"}
          size="sm"
          aria-label={`${action.label} ${source.label}`}
          onClick={() => runAction(action.actionId ?? "")}
        >
          {action.label}
        </Button>
      ))}
    </li>
  );
}

function Sources({ skills }: SkillsTabProps) {
  return (
    <HomeSection
      title={`Sources · ${skills.sources.length}`}
      trailing={
        <Button
          variant="ghost"
          size="sm"
          iconStart="add"
          onClick={() => runAction(skills.addSourceActionId)}
        >
          Add source
        </Button>
      }
    >
      <ul className="home-list">
        {skills.sources.map((source) => (
          <SourceRow key={source.id} source={source} />
        ))}
      </ul>
      {skills.restricted && (
        <p className="home-muted">
          Workspace sources are off in Restricted Mode
        </p>
      )}
      <div className="home-skill">
        <span className="home-skill-label home-muted">
          {skills.fetchedAt === null
            ? "Not refreshed yet"
            : `Updated ${ageText(skills.fetchedAt, Date.now())}`}
        </span>
        <Button
          variant="ghost"
          size="sm"
          iconStart="refresh"
          onClick={() => runAction(skills.refreshActionId)}
        >
          Refresh
        </Button>
      </div>
    </HomeSection>
  );
}

export function SkillsTab({ skills }: SkillsTabProps) {
  return (
    <div className="home-stack">
      <FlowSkills skills={skills} />
      <Installed skills={skills} />
      <Sources skills={skills} />
      <div className="home-actions-row">
        <Button
          variant="ghost"
          size="sm"
          iconEnd="link-external"
          onClick={() => runAction(skills.libraryActionId)}
        >
          Browse skills library
        </Button>
      </div>
    </div>
  );
}
