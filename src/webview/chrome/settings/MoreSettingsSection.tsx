import { Button } from "../../components/Button";
import { SettingRow } from "../../components/SettingRow";
import {
  MORE_SETTINGS_TITLE,
  moreSettingsForPage,
  type MoreSettingDef,
} from "../../settings/moreSettings";
import {
  SectionHeading,
  SettingsGroup,
  SettingsSection,
} from "./SettingsControls";
import { openNativeSetting } from "./settingsMessaging";
import { DebouncedTextarea } from "./DebouncedText";
import { SETTINGS_REGISTRY } from "../../../config/settingsRegistry";

const REGISTRY_DEFAULTS = new Map(
  SETTINGS_REGISTRY.map((entry) => [entry.key, entry.default]),
);

function bySection(items: MoreSettingDef[]): Array<[string, MoreSettingDef[]]> {
  const groups = new Map<string, MoreSettingDef[]>();
  for (const item of items) {
    groups.set(item.section, [...(groups.get(item.section) ?? []), item]);
  }
  return [...groups.entries()];
}

/**
 * Settings that only the native VS Code settings editor changes. Each row
 * opens that editor filtered to the one setting.
 */
export function MoreSettingsSection({
  pageId,
  settings = {},
  onUpdateSetting,
}: {
  pageId: string;
  settings?: Record<string, unknown>;
  onUpdateSetting?: (key: string, value: unknown) => void;
}) {
  const items = moreSettingsForPage(pageId);
  if (items.length === 0) return null;

  return (
    <SettingsSection id={`settings-more-${pageId}`}>
      <SectionHeading title={MORE_SETTINGS_TITLE} />
      <p className="ui-setting-note">
        These settings are changed in the VS Code settings editor.
      </p>
      {bySection(items).map(([section, rows]) => (
        <div className="settings-more-group" key={section}>
          <div className="settings-more-subheading">{section}</div>
          <SettingsGroup>
            {rows.map((item) => (
              <SettingRow
                key={item.key}
                label={item.label}
                description={item.description}
                settingKey={item.key}
                testId={`setting-${item.key}`}
                controlWidth={item.control ? "wide" : "auto"}
              >
                {item.control === "textarea" ? (
                  <DebouncedTextarea
                    rows={item.rows}
                    spellCheck={false}
                    aria-label={item.label}
                    value={String(
                      settings[item.key] ??
                        REGISTRY_DEFAULTS.get(item.key) ??
                        "",
                    )}
                    onCommit={(value) => onUpdateSetting?.(item.key, value)}
                  />
                ) : (
                  <Button
                    iconEnd="link-external"
                    onClick={() => openNativeSetting(item.key)}
                    aria-label={`Open ${item.label} in VS Code settings`}
                  >
                    Open in VS Code settings
                  </Button>
                )}
              </SettingRow>
            ))}
          </SettingsGroup>
        </div>
      ))}
    </SettingsSection>
  );
}
