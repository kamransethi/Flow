/**
 * React hook for IronCalc WASM initialisation and Model lifecycle.
 * Matches the pattern used in Tolaria's useSheetWorkbookController.
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { init, Model } from "@ironcalc/workbook";
import { buildModelFromCsv, type SheetMeta } from "./csvModelBridge";
import { TSV_DELIMITER } from "../utils/sheetCsv";
import { base64ToBytes } from "../extensions/contentRenderers/ironCalcEmbed";

interface IronCalcModelState {
  model: Model | null;
  refreshId: number;
  /** Why the engine or model could not load; null while loading/ready. */
  error: string | null;
  /** Try initialising the engine and building the model again. */
  retry: () => void;
  /** Call after programmatic model mutations to force IronCalc to re-render. */
  bumpRefresh: () => void;
}

let wasmInitPromise: Promise<void> | null = null;

export function ensureWasmInitialised(wasmUri: string): Promise<void> {
  if (!wasmInitPromise) {
    wasmInitPromise = (init as unknown as (input: string) => Promise<void>)(
      wasmUri,
    ).catch((err) => {
      wasmInitPromise = null;
      throw err;
    });
  }
  return wasmInitPromise;
}

export function useIronCalcModel(
  csv: string,
  wasmUri: string,
  meta: SheetMeta | null,
  icBase64?: string | null,
  format: "csv" | "tsv" | "xlsx" = "csv",
  skip = false,
): IronCalcModelState {
  const [model, setModel] = useState<Model | null>(null);
  const [refreshId, setRefreshId] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const modelRef = useRef<Model | null>(null);

  useEffect(() => {
    if (skip) return;
    let cancelled = false;
    setError(null);
    setModel(null);

    ensureWasmInitialised(wasmUri)
      .then(() => {
        if (cancelled) return;
        let m: Model;
        if (format === "xlsx" && icBase64) {
          // IronCalc deserializes its own binary format — nothing to map, so
          // there is no lossy fallback path to retry here.
          m = Model.fromBytes(base64ToBytes(icBase64), "en");
        } else {
          const delimiter = format === "tsv" ? TSV_DELIMITER : ",";
          try {
            m = buildModelFromCsv(csv, meta, delimiter);
          } catch (metaError) {
            try {
              m = buildModelFromCsv(csv, null, delimiter);
            } catch (err) {
              throw err ?? metaError;
            }
          }
        }
        modelRef.current = m;
        setModel(m);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
      });

    return () => {
      cancelled = true;
      modelRef.current?.free();
      modelRef.current = null;
    };
  }, [attempt]); // retry bumps attempt; inputs are fixed for a panel instance

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const bumpRefresh = useCallback(() => {
    setRefreshId((id) => id + 1);
  }, []);

  return { model, refreshId, error, retry, bumpRefresh };
}
