/**
 * `DialogSystem.form` builds its controls with generated ids. Callers whose
 * inputs are addressed by a stable id (tests, e2e specs, other modules) re-key
 * the control after `openForm()` with this helper, which also rewires the label
 * and description so accessibility relations stay intact.
 */
export function adoptControlId<T extends HTMLElement>(
  control: T,
  id: string,
): T {
  const oldId = control.id;
  const root = control.closest<HTMLElement>(".ui-field");
  control.id = id;
  if (!root) return control;
  root.dataset.controlId = id;
  root.querySelector("label")?.setAttribute("for", id);
  const desc = root.querySelector(".ui-field-description");
  if (desc) desc.id = `${id}-desc`;
  const describedBy = control.getAttribute("aria-describedby");
  if (describedBy) {
    control.setAttribute("aria-describedby", describedBy.replace(oldId, id));
  }
  return control;
}
