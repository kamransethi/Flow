import type { PageDef } from "../settingsPageTypes";

export const doctorPage: PageDef = {
  id: "doctor",
  label: "Doctor",
  icon: "pulse",
  title: "Doctor",
  description:
    "Diagnose environment prerequisites — Python/uv, Node, diagram and export tooling — and get a fix hint for anything that's missing.",
  // All Doctor UI is rendered by DoctorSection — groups array is intentionally empty.
  keywords: ["diagnostics", "troubleshoot", "python", "node", "uv", "health"],
  groups: [],
};
