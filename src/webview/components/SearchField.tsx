/**
 * SearchField.tsx — the header search used by full-page panels (Settings,
 * Skills Library): search icon, input, and a Clear button while there is
 * text. Escape clears a non-empty query and stops there, so the panel's own
 * Escape handler only runs on an empty field. Styles: shared/ui/search-field.css.
 */

import type { KeyboardEvent, RefObject } from "react";
import { Input } from "./Field";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";

export interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** Placeholder and accessible name. */
  placeholder: string;
  id?: string;
  /** Wrapper element, for callers that focus the input inside it. */
  rootRef?: RefObject<HTMLDivElement | null>;
  /** Runs before the built-in Escape handling; preventDefault skips it. */
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  "data-testid"?: string;
}

export function SearchField({
  value,
  onChange,
  placeholder,
  id,
  rootRef,
  onKeyDown,
  "data-testid": testId,
}: SearchFieldProps) {
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;
    if (event.key === "Escape" && value) {
      event.preventDefault();
      event.stopPropagation();
      onChange("");
    }
  };

  return (
    <div className="ui-search-field" role="search" ref={rootRef}>
      <span className="ui-search-field-icon">
        <Icon name="search" size={16} />
      </span>
      <Input
        id={id}
        type="search"
        className="ui-search-field-input"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        autoComplete="off"
        spellCheck={false}
        data-testid={testId}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
      />
      {value ? (
        <span className="ui-search-field-clear">
          <IconButton
            icon="close"
            label="Clear search"
            size="sm"
            onClick={() => onChange("")}
          />
        </span>
      ) : null}
    </div>
  );
}
