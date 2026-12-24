import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type InputHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { Input, Textarea } from "../../components/Field";

export const TEXT_COMMIT_DELAY_MS = 400;

/**
 * Text that commits after a pause or on blur. The typed text stays local so
 * the field is not reset by the round trip to the host.
 */
export function DebouncedTextInput({
  value,
  onCommit,
  ...rest
}: {
  value: string;
  onCommit: (value: string) => void;
} & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "size"
>) {
  const [draft, setDraft] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<string | null>(null);
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (pending.current !== null) {
      const next = pending.current;
      pending.current = null;
      commitRef.current(next);
    }
  }, []);

  useEffect(() => flush, [flush]);

  return (
    <Input
      {...rest}
      value={draft ?? value}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        pending.current = next;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(flush, TEXT_COMMIT_DELAY_MS);
      }}
      onBlur={() => {
        flush();
        setDraft(null);
      }}
    />
  );
}

/** Multi-line twin of `DebouncedTextInput`: commits after a pause or on blur. */
export function DebouncedTextarea({
  value,
  onCommit,
  ...rest
}: {
  value: string;
  onCommit: (value: string) => void;
} & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange">) {
  const [draft, setDraft] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<string | null>(null);
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (pending.current !== null) {
      const next = pending.current;
      pending.current = null;
      commitRef.current(next);
    }
  }, []);

  useEffect(() => flush, [flush]);

  return (
    <Textarea
      {...rest}
      value={draft ?? value}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        pending.current = next;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(flush, TEXT_COMMIT_DELAY_MS);
      }}
      onBlur={() => {
        flush();
        setDraft(null);
      }}
    />
  );
}
