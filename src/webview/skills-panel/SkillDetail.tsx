/**
 * SkillDetail.tsx — the S3 detail pane: header, badges, harness callout,
 * Add / Update / Remove, version picker and the Overview / Files / Versions
 * tabs. SKILL.md is rendered with markdown-it (`html: false`); links only
 * leave the webview through the host, and only https ones.
 */

import { useEffect, useMemo, useRef, type MouseEvent } from "react";
import MarkdownIt from "markdown-it";
import { Badge } from "../components/Badge";
import { Button } from "../components/Button";
import { IconButton } from "../components/IconButton";
import { MenuButton } from "../components/Menu";
import { Select } from "../components/Field";
import { Tabs } from "../components/Tabs";
import type {
  CatalogSkill,
  InstalledSkill,
  SkillDetail as SkillDetailData,
} from "../../shared/skillsLibrary";
import { LifecycleBadge, RiskBadge } from "./SkillCard";
import {
  fileCountText,
  formatSize,
  invocationLabel,
  isOpenableUrl,
  trustLabel,
  type CardBadgeFacts,
} from "./skillsModel";

const markdown = new MarkdownIt({ html: false, linkify: true });

export const HARNESS_COPY =
  "This workspace doesn't have the skill's harness folder, so it can't find its templates.";

export const requiresCliCopy = (cli: string): string =>
  `This skill runs ${cli} commands. Install ${cli} and sign in before you use it.`;

export type DetailTab = "overview" | "files" | "versions";
export type AddTargetKind = "workspace" | "global";

export interface VersionChoice {
  value: string;
  label: string;
}

/** Version picker entries: tags newest first, else the default branch as "main". */
export function versionChoices(
  detail: SkillDetailData | null,
): VersionChoice[] {
  if (detail && detail.versions.length > 0) {
    return detail.versions.map((v, i) => ({
      value: v.ref,
      label: i === 0 ? `${v.version} (latest)` : v.version,
    }));
  }
  return [{ value: detail?.defaultRef ?? "main", label: "main" }];
}

export interface SkillDetailProps {
  skill: CatalogSkill;
  detail: SkillDetailData | null;
  facts: CardBadgeFacts;
  copies: InstalledSkill[];
  tab: DetailTab;
  onTabChange: (tab: DetailTab) => void;
  versionRef: string;
  onVersionChange: (ref: string) => void;
  /** Why adding is unavailable (offline), or null. */
  addDisabledReason: string | null;
  busyId: string | null;
  onClose: () => void;
  onAdd: (kind: AddTargetKind) => void;
  onUpdate: (item: InstalledSkill) => void;
  onRemove: (item: InstalledSkill) => void;
  onOpenUrl: (url: string) => void;
}

function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

export function SkillDetailPane(props: SkillDetailProps) {
  const { skill, detail, facts, copies, tab } = props;
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), [skill.id]);

  const html = useMemo(
    () =>
      detail
        ? markdown.render(detail.body.replace(/<!--[\s\S]*?-->/g, ""))
        : "",
    [detail],
  );
  const versions = versionChoices(detail);
  const flowCopy = copies.find((c) => c.managedBy === "flow") ?? null;

  const onBodyClick = (event: MouseEvent<HTMLDivElement>): void => {
    const anchor = (event.target as HTMLElement).closest("a");
    if (!anchor) return;
    event.preventDefault();
    const href = anchor.getAttribute("href") ?? "";
    if (isOpenableUrl(href)) props.onOpenUrl(href);
  };

  const reviews = skill.reviews
    .map((r) =>
      r.signedAt ? `${r.role} signed ${r.signedAt.slice(0, 10)}` : r.role,
    )
    .join(", ");

  return (
    <section
      className="skills-detail"
      role="region"
      aria-label={skill.name}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          props.onClose();
        }
      }}
    >
      <div className="skills-detail-head">
        <Button
          variant="ghost"
          size="sm"
          iconStart="arrow-left"
          className="skills-detail-back"
          onClick={props.onClose}
        >
          Back
        </Button>
        <h2 ref={headingRef} tabIndex={-1} className="skills-detail-title">
          {skill.name}
        </h2>
        {isOpenableUrl(skill.folderUrl) ? (
          <IconButton
            icon="link-external"
            label={`Open ${skill.name} on GitHub`}
            size="sm"
            onClick={() => props.onOpenUrl(skill.folderUrl)}
          />
        ) : null}
        <IconButton
          icon="close"
          label="Close detail"
          size="sm"
          className="skills-detail-close"
          onClick={props.onClose}
        />
      </div>
      <p className="skills-detail-description">{skill.description}</p>
      <div className="skills-badges">
        <Badge size="sm">{skill.category}</Badge>
        {skill.trust !== "none" ? (
          <Badge variant="accent" size="sm">
            {skill.trust === "certified" ? "Certified" : "Reviewed"}
          </Badge>
        ) : null}
        <LifecycleBadge lifecycle={skill.lifecycle} />
        <RiskBadge risk={skill.risk} />
        {skill.audience ? <Badge size="sm">{skill.audience}</Badge> : null}
        {skill.tags.slice(0, 3).map((tag) => (
          <Badge key={tag} size="sm">
            {tag}
          </Badge>
        ))}
      </div>
      {facts.needsHarness ? (
        <div className="skills-callout" role="note">
          {HARNESS_COPY}
        </div>
      ) : null}
      {skill.requiresCli ? (
        <div className="skills-callout" role="note">
          {requiresCliCopy(skill.requiresCli)}
        </div>
      ) : null}
      <div className="skills-detail-actions">
        {flowCopy ? (
          <>
            {flowCopy.updateAvailable ? (
              <Button
                variant="primary"
                loading={props.busyId === flowCopy.id}
                disabled={!!props.addDisabledReason}
                disabledReason={props.addDisabledReason ?? undefined}
                onClick={() => props.onUpdate(flowCopy)}
              >
                {`Update to ${flowCopy.updateAvailable}`}
              </Button>
            ) : (
              <Button
                variant="secondary"
                disabled
                disabledReason="Already added"
              >
                Added
              </Button>
            )}
            <Button
              variant="danger"
              iconStart="trash"
              onClick={() => props.onRemove(flowCopy)}
            >
              Remove
            </Button>
          </>
        ) : (
          <span className="skills-split">
            <Button
              variant="primary"
              disabled={!!props.addDisabledReason}
              disabledReason={props.addDisabledReason ?? undefined}
              onClick={() => props.onAdd("workspace")}
            >
              Add to workspace
            </Button>
            <MenuButton
              label="More add options"
              icon="chevron-down"
              items={[
                {
                  type: "item",
                  label: "Add to global folders…",
                  disabled: !!props.addDisabledReason,
                  disabledReason: props.addDisabledReason ?? undefined,
                  onSelect: () => props.onAdd("global"),
                },
              ]}
            />
          </span>
        )}
        <label className="skills-inline-field">
          <span>Version</span>
          <Select
            size="sm"
            aria-label="Version"
            value={props.versionRef}
            options={versions}
            onChange={(e) => props.onVersionChange(e.target.value)}
          />
        </label>
      </div>
      <Tabs
        label="Skill detail"
        value={tab}
        onChange={(v) => props.onTabChange(v as DetailTab)}
        tabs={[
          { value: "overview", label: "Overview" },
          {
            value: "files",
            label: `Files · ${detail?.files.length ?? skill.fileCount}`,
          },
          {
            value: "versions",
            label: `Versions · ${detail?.versions.length ?? 0}`,
          },
        ]}
      >
        {tab === "overview" ? (
          <>
            <dl className="skills-facts">
              <Fact label="Source">
                {skill.sourceLabel} ·{" "}
                {skill.folderUrl.split("/").slice(-2).join("/")}
              </Fact>
              {facts.customSource ? (
                <Fact label="Origin">
                  {`${facts.customSource}, a source you added`}
                </Fact>
              ) : null}
              <Fact label="Owner">{skill.owner ?? "Not set"}</Fact>
              <Fact label="Trust">{trustLabel(skill.trust)}</Fact>
              <Fact label="Invocation">{invocationLabel(skill)}</Fact>
              {skill.triggers.length > 0 ? (
                <Fact label="Use with">{skill.triggers.join(" · ")}</Fact>
              ) : null}
              <Fact label="Reviews">{reviews || "None"}</Fact>
              <Fact label="Allowed tools">
                {skill.allowedTools ?? "Not declared (agent default)"}
              </Fact>
              <Fact label="Size">
                {fileCountText(skill.fileCount)} · {formatSize(skill.sizeBytes)}
              </Fact>
            </dl>
            {detail ? (
              <div
                className="skills-prose md-prose"
                onClick={onBodyClick}
                dangerouslySetInnerHTML={{ __html: html }}
              />
            ) : (
              <p className="skills-muted">Loading instructions…</p>
            )}
          </>
        ) : tab === "files" ? (
          <ul className="skills-files">
            {(detail?.files ?? []).map((f) => (
              <li key={f.path}>
                <span>{f.path}</span>
                <span className="skills-muted">{formatSize(f.size)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="skills-files">
            {versions.map((v) => (
              <li key={v.value}>{v.label}</li>
            ))}
          </ul>
        )}
      </Tabs>
    </section>
  );
}
