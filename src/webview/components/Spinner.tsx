import { spinnerModel, type SpinnerSize } from "../core/uiButtonModel";

export interface SpinnerProps {
  size?: SpinnerSize;
  /** Accessible name; defaults to "Loading". */
  label?: string;
}

export function Spinner({ size = "md", label }: SpinnerProps) {
  const model = spinnerModel(size, label);
  return (
    <span
      className={model.className}
      role={model.attrs.role}
      aria-label={model.attrs["aria-label"]}
    />
  );
}
