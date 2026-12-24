import type { FeatureActivator } from "../../core/featureActivator";
import { logWarn, logError } from "../../core/logger";
import { runAllDoctorChecks } from "../../services/doctorChecks";

export const doctorActivator: FeatureActivator = {
  id: "doctor",
  activate: () => {
    // Doctor: run every registered check once in the background so failures
    // surface via the shared logger (and its status bar indicator) even if
    // the user never opens Settings. See
    // docs/superpowers/specs/2026-10-11-doctor-diagnostics-design.md.
    void runAllDoctorChecks().then((results) => {
      for (const { label, result } of results) {
        if (result.status === "fail") {
          logError(`[Doctor][${label}]`, result.detail, { toast: false });
        } else if (result.status === "warn") {
          logWarn(`[Doctor][${label}]`, result.detail);
        }
      }
    });
  },
};
