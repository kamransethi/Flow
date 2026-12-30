/** Adapters from `DialogSystem.form` field and button specs to the shared DOM builders. */

import { createButton as createSharedButton } from "./uiDomButtons";
import {
  createField as createSharedField,
  createInput,
  createNumberInput,
  createSelect,
  createTextarea,
  setFieldError,
} from "./uiDomFields";

export type DialogButtonVariant =
  "primary" | "secondary" | "danger" | "danger-solid";

export function createButton(opts: {
  label: string;
  variant: DialogButtonVariant;
  type?: "button" | "submit";
  iconStart?: string;
  onClick?: () => void;
}): HTMLButtonElement {
  const solid = opts.variant === "danger-solid";
  const btn = createSharedButton({
    label: opts.label,
    variant: opts.variant === "danger-solid" ? "danger" : opts.variant,
    solid,
    iconStart: opts.iconStart,
    onClick: opts.onClick,
  });
  if (opts.type) btn.type = opts.type;
  return btn;
}

export interface FieldParts {
  root: HTMLElement;
  control: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
  setError(message: string | undefined): void;
}

export function createField(opts: {
  id: string;
  label: string;
  type: "text" | "textarea" | "select" | "number";
  value: string;
  placeholder?: string;
  hint?: string;
  required?: boolean;
  className?: string;
  autocomplete?: string;
  rows?: number;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  options?: ReadonlyArray<{ value: string; label: string }>;
}): FieldParts {
  const common = {
    id: opts.id,
    value: opts.value,
    required: opts.required,
    className: opts.className,
    autocomplete: opts.autocomplete,
  };
  const control =
    opts.type === "textarea"
      ? createTextarea({
          ...common,
          placeholder: opts.placeholder,
          rows: opts.rows,
        })
      : opts.type === "select"
        ? createSelect({ ...common, options: [...(opts.options ?? [])] })
        : opts.type === "number"
          ? createNumberInput({
              ...common,
              placeholder: opts.placeholder,
              min: opts.min,
              max: opts.max,
              step: opts.step,
              integer: opts.integer,
            })
          : createInput({ ...common, placeholder: opts.placeholder });
  const root = createSharedField({
    label: opts.label,
    control,
    description: opts.hint,
    required: opts.required,
    id: opts.id,
  });
  return {
    root,
    control,
    setError: (message) => setFieldError(root, message),
  };
}
