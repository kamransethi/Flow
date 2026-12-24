import { memo, useState } from "react";
import { Badge } from "../../../components/Badge";
import { Button } from "../../../components/Button";
import type { BadgeVariant } from "../../../core/uiButtonModel";
import { copyToClipboard } from "../../../utils/clipboardUtils";

type DoctorStatus = "pass" | "warn" | "fail" | "skip";

interface DoctorToolView {
  name: string;
  status: DoctorStatus;
  version?: string;
  path?: string;
  note?: string;
}

interface DoctorFixView {
  commands: string[];
  docsUrl: string;
  note?: string;
}

interface DoctorCheckResultView {
  id: string;
  label: string;
  description?: string;
  status: DoctorStatus;
  detail: string;
  fixHint?: string;
  fix?: DoctorFixView;
  tools?: DoctorToolView[];
}

const STATUS_LABEL: Record<DoctorStatus, string> = {
  pass: "OK",
  warn: "Warning",
  fail: "Failed",
  skip: "Not checked",
};

const STATUS_VARIANT: Record<DoctorStatus, BadgeVariant> = {
  pass: "success",
  warn: "warning",
  fail: "danger",
  skip: "neutral",
};

function DoctorToolLine({ tool }: { tool: DoctorToolView }) {
  return (
    <div className="settings-doctor-tool">
      <Badge variant={STATUS_VARIANT[tool.status]} size="sm">
        {STATUS_LABEL[tool.status]}
      </Badge>
      <span className="settings-doctor-tool-text">
        <span className="settings-doctor-mono">{tool.name}</span>
        {tool.version ? ` ${tool.version}` : ""}
        {tool.note ? ` \u2014 ${tool.note}` : ""}
      </span>
      {tool.path && (
        <span className="settings-doctor-path settings-doctor-mono">
          {tool.path}
        </span>
      )}
    </div>
  );
}

function DoctorCommandLine({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void copyToClipboard(command).then((ok) => setCopied(ok));
  };
  return (
    <div className="settings-doctor-command">
      <code className="settings-doctor-mono">{command}</code>
      <Button variant="ghost" size="sm" onClick={copy}>
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

/** Flow only reads this Mac's state, so it shows the commands to run. */
function DoctorFixBlock({ fix }: { fix: DoctorFixView }) {
  return (
    <div className="settings-doctor-fix-block">
      {fix.note && <span className="settings-doctor-muted">{fix.note}</span>}
      {fix.commands.length > 0 && (
        <span className="settings-doctor-muted">Run in Terminal:</span>
      )}
      {fix.commands.map((command) => (
        <DoctorCommandLine key={command} command={command} />
      ))}
    </div>
  );
}

function DoctorCheckRow({ check }: { check: DoctorCheckResultView }) {
  return (
    <div className="settings-doctor-check">
      <div className="settings-doctor-check-head">
        <span className="settings-doctor-check-label">{check.label}</span>
        <Badge variant={STATUS_VARIANT[check.status]}>
          {STATUS_LABEL[check.status]}
        </Badge>
      </div>
      {check.description && (
        <span className="settings-doctor-muted">{check.description}</span>
      )}
      {check.tools?.map((tool) => (
        <DoctorToolLine key={tool.name} tool={tool} />
      ))}
      <span className="settings-doctor-muted">{check.detail}</span>
      {check.fix && check.status !== "pass" && (
        <DoctorFixBlock fix={check.fix} />
      )}
      {!check.fix && check.fixHint && check.status !== "pass" && (
        <span
          className={
            check.status === "fail"
              ? "settings-doctor-fix settings-doctor-fix-fail"
              : "settings-doctor-fix"
          }
        >
          Fix: {check.fixHint}
        </span>
      )}
    </div>
  );
}

function summarize(results: DoctorCheckResultView[]): string {
  const count = (s: DoctorStatus) =>
    results.filter((r) => r.status === s).length;
  return `${count("pass")} OK \u00b7 ${count("warn")} warnings \u00b7 ${count("fail")} failed \u00b7 ${count("skip")} not checked`;
}

export interface DoctorSectionProps {
  settings: Record<string, unknown>;
  onRunDoctorChecks: () => void;
}

export const DoctorSection = memo(function DoctorSection({
  settings,
  onRunDoctorChecks,
}: DoctorSectionProps) {
  const results =
    (settings["_doctorResults"] as DoctorCheckResultView[] | undefined) ?? [];
  const running = !!(settings["_doctorRunning"] as boolean | undefined);

  return (
    <div className="settings-doctor">
      <Button
        className="settings-doctor-run"
        loading={running}
        onClick={onRunDoctorChecks}
      >
        {running ? "Running\u2026" : "Re-run Diagnostics"}
      </Button>
      {results.length > 0 && (
        <span className="settings-doctor-muted">{summarize(results)}</span>
      )}
      <div className="settings-doctor-list">
        {results.map((check) => (
          <DoctorCheckRow key={check.id} check={check} />
        ))}
      </div>
    </div>
  );
});
