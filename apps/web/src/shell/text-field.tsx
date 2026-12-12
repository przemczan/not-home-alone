import { useId, type InputHTMLAttributes } from "react";

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "onChange" | "value">;

interface TextFieldProps extends InputProps {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** Shown under the field, and read with it. */
  readonly hint?: string | undefined;
  /** What is wrong with the value; marks the field invalid. */
  readonly error?: string | undefined;
}

/** A labelled input, with its hint and its error read along with it. */
export function TextField({ label, value, onChange, hint, error, ...input }: TextFieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint === undefined ? "" : hintId, error === undefined ? "" : errorId]
    .filter((part) => part !== "")
    .join(" ");
  return (
    <div className="mb-4 flex max-w-96 flex-col gap-1">
      <label htmlFor={id} className="type-label text-fg-1">
        {label}
      </label>
      <input
        {...input}
        id={id}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={describedBy === "" ? undefined : describedBy}
        className="h-control-md rounded-control border border-solid border-border-control bg-surface px-3 text-fg-1"
      />
      {hint === undefined ? null : (
        <p id={hintId} className="m-0 type-caption text-fg-3">
          {hint}
        </p>
      )}
      {error === undefined ? null : (
        <p id={errorId} className="m-0 type-caption text-danger-fg">
          {error}
        </p>
      )}
    </div>
  );
}
