import { useContext, useEffect, useRef } from "react";
import {
  createCombobox,
  type ComboboxHandle,
  type ComboboxOption,
  type CreateComboboxOptions,
} from "../core/uiDomCombobox";
import { FieldContext, type ControlSize } from "./Field";

export type { ComboboxOption } from "../core/uiComboboxModel";

export interface ComboboxProps {
  /** Static options, filtered as the user types. Ignored when `loadOptions` is set. */
  options?: readonly ComboboxOption[];
  /** Fetch options for the typed text (debounced). Shows loading, empty and error states. */
  loadOptions?: (query: string) => Promise<readonly ComboboxOption[]>;
  /** Selected option value, or the typed text when `allowFreeText`. */
  value: string;
  onValueChange: (value: string, option?: ComboboxOption) => void;
  /** Accept text that matches no option as the value. */
  allowFreeText?: boolean;
  openOnFocus?: boolean;
  id?: string;
  name?: string;
  "aria-label"?: string;
  placeholder?: string;
  size?: ControlSize;
  className?: string;
  required?: boolean;
  invalid?: boolean;
  disabled?: boolean;
  emptyText?: string;
  loadingText?: string;
  debounceMs?: number;
}

/**
 * React face of the shared combobox. It mounts the same DOM builder the dialogs
 * use, so keyboard behaviour and markup cannot drift between the two.
 */
export function Combobox(props: ComboboxProps) {
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<ComboboxHandle | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const field = useContext(FieldContext);

  useEffect(() => {
    const p = latest.current;
    const opts: CreateComboboxOptions = {
      options: p.options,
      // Read through `latest` so a new closure each render does not remount.
      loadOptions: p.loadOptions
        ? (q) => latest.current.loadOptions!(q)
        : undefined,
      value: p.value,
      allowFreeText: p.allowFreeText,
      openOnFocus: p.openOnFocus,
      onChange: (v, o) => latest.current.onValueChange(v, o),
      id: p.id ?? field?.id,
      name: p.name,
      ariaLabel: p["aria-label"],
      placeholder: p.placeholder,
      size: p.size,
      className: p.className,
      required: p.required ?? field?.required,
      invalid: p.invalid ?? field?.invalid,
      disabled: p.disabled,
      emptyText: p.emptyText,
      loadingText: p.loadingText,
      debounceMs: p.debounceMs,
    };
    const created = createCombobox(opts);
    handle.current = created;
    host.current?.appendChild(created.root);
    return () => {
      created.destroy();
      handle.current = null;
    };
    // The builder owns its DOM; the effects below sync later prop changes.
  }, [Boolean(props.loadOptions)]);

  useEffect(() => {
    if (props.options) handle.current?.setOptions(props.options);
  }, [props.options]);

  useEffect(() => {
    const h = handle.current;
    if (h && h.getValue() !== props.value) h.setValue(props.value);
  }, [props.value]);

  useEffect(() => {
    handle.current?.setDisabled(!!props.disabled);
  }, [props.disabled]);

  const describedBy = field?.describedBy;
  const invalid = props.invalid ?? field?.invalid;
  useEffect(() => {
    const input = handle.current?.input;
    if (!input) return;
    if (describedBy) input.setAttribute("aria-describedby", describedBy);
    else input.removeAttribute("aria-describedby");
    input.classList.toggle("ui-input-invalid", !!invalid);
    if (invalid) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
  }, [describedBy, invalid]);

  return <div ref={host} className="ui-combobox-host" />;
}
