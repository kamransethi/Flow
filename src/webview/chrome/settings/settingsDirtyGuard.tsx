/**
 * settingsDirtyGuard.tsx — lets a Settings page with an unsaved draft block
 * navigation to another page until the user confirms discarding it.
 *
 * Only one page is mounted at a time, so a single flag is enough. A page
 * reports through `useReportSettingsDirty`; its unmount cleanup clears the
 * flag, which is also how a confirmed discard drops the draft.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { confirmDestructive } from "./confirmDestructive";

type ReportDirty = (dirty: boolean) => void;

const SettingsDirtyContext = createContext<ReportDirty>(() => {});

export const SettingsDirtyProvider = SettingsDirtyContext.Provider;

export function useReportSettingsDirty(dirty: boolean): void {
  const report = useContext(SettingsDirtyContext);
  useEffect(() => {
    report(dirty);
  }, [dirty, report]);
  useEffect(() => () => report(false), [report]);
}

export function useSettingsNavigationGuard(
  activePage: string,
  setActivePage: (pageId: string) => void,
) {
  const dirtyRef = useRef(false);
  const report = useCallback<ReportDirty>((dirty) => {
    dirtyRef.current = dirty;
  }, []);

  const requestNavigate = useCallback(
    async (pageId: string): Promise<void> => {
      if (pageId === activePage) return;
      if (dirtyRef.current) {
        const discard = await confirmDestructive({
          title: "Discard unsaved changes?",
          message:
            "You have unsaved changes on this page. Cancel to stay and keep editing, or discard them and leave.",
          confirmLabel: "Discard",
        });
        if (!discard) return;
      }
      dirtyRef.current = false;
      setActivePage(pageId);
    },
    [activePage, setActivePage],
  );

  const providerValue = useMemo(() => report, [report]);
  return { requestNavigate, providerValue };
}
