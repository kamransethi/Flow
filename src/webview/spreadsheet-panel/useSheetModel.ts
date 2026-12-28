/** React hook that generates the ephemeral IronCalc model for Flow Sheets. */
import { useCallback, useEffect, useRef, useState } from "react";
import type { Model } from "@ironcalc/workbook";
import type {
  SheetColumn,
  SheetRow,
} from "../../shared/payloads/sheetPayloads";
import { buildSheetModel, type SheetColors } from "./sheetModelBuilder";
import { ensureWasmInitialised } from "./useIronCalcModel";

export function useSheetModel(
  rows: readonly SheetRow[],
  columns: readonly SheetColumn[],
  colors: SheetColors,
  wasmUri: string,
  enabled: boolean,
): {
  model: Model | null;
  error: string | null;
  buildMs: number;
  retry: () => void;
  bumpRefresh: () => void;
  refreshId: number;
} {
  const [model, setModel] = useState<Model | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [buildMs, setBuildMs] = useState(0);
  const [refreshId, setRefreshId] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const modelRef = useRef<Model | null>(null);

  useEffect(() => {
    if (!enabled) {
      setModel(null);
      return;
    }
    let cancelled = false;
    setError(null);
    ensureWasmInitialised(wasmUri)
      .then(() => {
        if (cancelled) return;
        const start = performance.now();
        const next = buildSheetModel(rows, columns, colors);
        const elapsed = performance.now() - start;
        modelRef.current?.free();
        modelRef.current = next;
        setBuildMs(elapsed);
        setModel(next);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [rows, columns, colors, wasmUri, enabled, attempt]);

  useEffect(
    () => () => {
      modelRef.current?.free();
      modelRef.current = null;
    },
    [],
  );

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const bumpRefresh = useCallback(() => setRefreshId((n) => n + 1), []);

  return { model, error, buildMs, retry, bumpRefresh, refreshId };
}
