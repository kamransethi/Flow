import { useEffect, useState } from "react";
import type { AiAvailability } from "../../../shared/aiAvailability";
import { getAiState, onAiStateChange } from "../../core/aiState";

/** The AI switch (ADR 0016); re-renders when a provider is turned on or off. */
export function useAiState(): AiAvailability {
  const [state, setState] = useState<AiAvailability>(getAiState);
  useEffect(() => {
    setState(getAiState());
    const off = onAiStateChange(setState);
    return () => {
      off();
    };
  }, []);
  return state;
}
