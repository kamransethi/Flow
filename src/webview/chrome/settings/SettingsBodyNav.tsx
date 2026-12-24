import { memo, useMemo } from "react";
import type { PageDef } from "../../../webview/settings/settingsPageDefs";
import { SideNav } from "../../components/SideNav";

interface SettingsBodyNavProps {
  pages: PageDef[];
  activePage: string;
  onSelect: (id: string) => void;
}

export const SettingsBodyNav = memo(function SettingsBodyNav({
  pages,
  activePage,
  onSelect,
}: SettingsBodyNavProps) {
  const groups = useMemo(
    () => [
      {
        items: pages.map((page) => ({
          id: page.id,
          label: page.label,
          icon: page.icon,
        })),
      },
    ],
    [pages],
  );
  return (
    <SideNav
      label="Settings sections"
      className="settings-nav"
      groups={groups}
      activeId={activePage}
      onSelect={onSelect}
    />
  );
});
