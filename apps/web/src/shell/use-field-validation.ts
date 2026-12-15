import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/** What a form's fields need to say what's wrong at the right time (spec.md › Forms). */
export interface FieldValidation<Name extends string> {
  /** The `<form>`, searched for the first `aria-invalid` field to focus. */
  readonly formRef: RefObject<HTMLFormElement | null>;
  /** Whether a field's error may show: it lost focus after a change, or the form was submitted. */
  readonly shows: (name: Name) => boolean;
  /** Called from a field's `onChange`, so losing focus checks it. */
  readonly changed: (name: Name) => void;
  /** Called from a field's `onBlur`: checks it if it changed. */
  readonly blurred: (name: Name) => void;
  /** On submit: checks these fields, then focuses the first that shows an error. */
  readonly checkAll: (names: readonly Name[]) => void;
  /** Focuses the first field with an error once the render under way is done, as after a server's answer. */
  readonly focusFirstError: () => void;
  /** Forgets these fields' checks, as when a field starts afresh or a step is left. */
  readonly forget: (names: readonly Name[]) => void;
}

/**
 * The form pattern's validation (spec.md › Forms): a field is checked when it loses focus once
 * changed, every field on submit, and focus then moves to the first `aria-invalid` field. The
 * caller decides what is wrong; this only says when a field's error may show.
 */
export function useFieldValidation<Name extends string>(): FieldValidation<Name> {
  const formRef = useRef<HTMLFormElement>(null);
  const [checked, setChecked] = useState<ReadonlySet<Name>>(() => new Set());
  // Changed since the page opened; a ref, as only the next blur reads it.
  const changedNames = useRef(new Set<Name>());
  // Counts the requests to focus, so the render that shows their errors focuses the first one.
  const [focusRequests, setFocusRequests] = useState(0);

  useEffect(() => {
    if (focusRequests === 0) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [focusRequests]);

  const check = useCallback((names: readonly Name[]) => {
    setChecked((current) =>
      names.every((name) => current.has(name)) ? current : new Set([...current, ...names]),
    );
  }, []);

  return {
    formRef,
    shows: (name) => checked.has(name),
    changed: (name) => {
      changedNames.current.add(name);
    },
    blurred: (name) => {
      if (changedNames.current.has(name)) check([name]);
    },
    checkAll: (names) => {
      check(names);
      setFocusRequests((count) => count + 1);
    },
    focusFirstError: () => {
      setFocusRequests((count) => count + 1);
    },
    forget: (names) => {
      for (const name of names) changedNames.current.delete(name);
      setChecked((current) =>
        names.some((name) => current.has(name))
          ? new Set([...current].filter((name) => !names.includes(name)))
          : current,
      );
    },
  };
}
