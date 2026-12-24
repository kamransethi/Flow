/**
 * SkillCard.tsx — one skill in the library grid, and the badge row shared
 * with the detail pane. Badges always carry text; risk adds a shield icon.
 */

import type { KeyboardEvent } from "react";
import { Badge } from "../components/Badge";
import { Icon } from "../components/Icon";
import type { CatalogSkill } from "../../shared/skillsLibrary";
import {
  cardAriaLabel,
  isHighRisk,
  lifecycleLabel,
  riskLabel,
  type CardBadgeFacts,
} from "./skillsModel";

export function LifecycleBadge({ lifecycle }: { lifecycle: string | null }) {
  const variant =
    lifecycle === "production" ? "success" : lifecycle ? "warning" : "neutral";
  return (
    <Badge variant={variant} size="sm">
      {lifecycleLabel(lifecycle)}
    </Badge>
  );
}

export function RiskBadge({ risk }: { risk: string | null }) {
  const high = isHighRisk(risk);
  return (
    <Badge variant={high ? "danger" : "neutral"} size="sm">
      {high ? <Icon name="shield" size={12} /> : null}
      {riskLabel(risk)}
    </Badge>
  );
}

export interface SkillBadgesProps {
  skill: CatalogSkill;
  facts: CardBadgeFacts;
}

export function SkillBadges({ skill, facts }: SkillBadgesProps) {
  return (
    <div className="skills-badges">
      {skill.trust === "certified" ? (
        <Badge variant="success" size="sm">
          <Icon name="check" size={12} />
          Certified
        </Badge>
      ) : (
        <LifecycleBadge lifecycle={skill.lifecycle} />
      )}
      <RiskBadge risk={skill.risk} />
      {facts.needsHarness ? (
        <Badge variant="warning" size="sm">
          Needs harness
        </Badge>
      ) : null}
      {skill.requiresCli ? (
        <Badge variant="warning" size="sm">
          {`Needs ${skill.requiresCli}`}
        </Badge>
      ) : null}
      {skill.alwaysOn ? (
        <Badge variant="info" size="sm">
          Always on
        </Badge>
      ) : null}
      {facts.installedWhere ? (
        <Badge variant="success" size="sm">
          <Icon name="check" size={12} />
          {facts.installedWhere}
        </Badge>
      ) : null}
      {facts.updateAvailable ? (
        <Badge variant="info" size="sm">
          Update
        </Badge>
      ) : null}
      <span className="skills-version">{skill.version ?? "main"}</span>
    </div>
  );
}

export interface SkillCardProps {
  skill: CatalogSkill;
  facts: CardBadgeFacts;
  selected: boolean;
  /** Roving tab stop: only one card in the grid is tabbable. */
  tabbable: boolean;
  onOpen: (skill: CatalogSkill) => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
}

export function SkillCard({
  skill,
  facts,
  selected,
  tabbable,
  onOpen,
  onKeyDown,
}: SkillCardProps) {
  return (
    <div
      role="gridcell"
      className={selected ? "skills-card is-selected" : "skills-card"}
      data-skill-id={skill.id}
      tabIndex={tabbable ? 0 : -1}
      aria-selected={selected}
      aria-label={cardAriaLabel(skill, facts)}
      onClick={() => onOpen(skill)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen(skill);
          return;
        }
        onKeyDown(event);
      }}
    >
      <div className="skills-card-head">
        <span className="skills-card-name">{skill.name}</span>
        <span className="skills-card-source">{skill.sourceLabel}</span>
      </div>
      {facts.customSource ? (
        <span className="skills-muted">{`From ${facts.customSource}`}</span>
      ) : null}
      <p className="skills-card-description">{skill.description}</p>
      <SkillBadges skill={skill} facts={facts} />
    </div>
  );
}
