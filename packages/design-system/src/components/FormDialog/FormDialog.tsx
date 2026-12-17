import { useEffect, useId, useRef, useState } from "react";
import type * as React from "react";
import { breakpointQueries } from "../../lib/breakpoints.ts";
import { useMediaQuery } from "../../lib/useMediaQuery.ts";
import { Button } from "../Button/index.ts";
import { Dialog } from "../Dialog/index.ts";
import { Drawer } from "../Drawer/index.ts";
import { FormActions } from "../FormActions/index.ts";

/** The form's primary action: its submit button. */
export interface FormDialogPrimary {
  /** What happens, in the screen's language: "Make the folder", "Save changes". */
  label: string;
  /**
   * True while the form saves: the button shows a spinner and the fields are read-only.
   * @defaultValue false
   */
  loading?: boolean;
  /**
   * `danger` when submitting the form is the destructive answer itself, such as "Turn down".
   * @defaultValue "primary"
   */
  variant?: "primary" | "danger";
  /**
   * True while the form can't be sent at all, such as offline: the button is disabled and Enter
   * submits nothing. Say why in the form, so the member isn't left guessing.
   * @defaultValue false
   */
  disabled?: boolean;
}

export interface FormDialogProps {
  /** Shown while true; it never closes itself, but asks with `onOpenChange(false)`. */
  open: boolean;
  /** Called with false on Cancel, Escape, ✕, a click outside and, on a phone, a drag down. */
  onOpenChange: (open: boolean) => void;
  /** The form's heading; it names the dialog. */
  title: React.ReactNode;
  /** A line under the title. */
  description?: React.ReactNode;
  /** The fields: Fields, FieldRows and FieldGroups, 16px apart. */
  children?: React.ReactNode;
  /** The submit button. */
  primary: FormDialogPrimary;
  /** The Cancel button's label in the screen's language. */
  cancelLabel: string;
  /** The ✕ button's name in the screen's language. */
  closeLabel: string;
  /** A destructive Button on the far left of the actions, such as "Delete the folder". */
  destructive?: React.ReactNode;
  /** The server's error, an Alert above the actions. */
  error?: React.ReactNode;
  /**
   * Called on submit, by the primary button or Enter in a field; the page doesn't reload. Show the
   * fields' errors in the same update: focus then moves to the first field with one.
   */
  onSubmit: (event: React.SubmitEvent<HTMLFormElement>) => void;
  /** The element focused when the form opens, such as its first field; the first focusable element when left out. */
  initialFocus?: React.RefObject<HTMLElement | null>;
}

/**
 * The one way a form opens (spec.md › Forms): a Dialog `form-max` (560px) wide from 768px, and a
 * Vaul bottom sheet up to 92% of the height on phones, closed by a drag or ✕. It holds one
 * `<form>`: the fields scroll, and the actions stay in view under them, above the keyboard and the
 * home indicator on a phone. A submit that leaves errors moves focus to the first field with one
 * (`aria-invalid="true"`), and while it saves the fields are read-only and the primary shows a
 * spinner.
 *
 * @example
 * <FormDialog
 *   open={open}
 *   onOpenChange={setOpen}
 *   title="New folder"
 *   primary={{ label: "Make the folder", loading: create.isPending }}
 *   cancelLabel="Cancel"
 *   closeLabel="Close"
 *   error={create.isError ? <Alert tone="danger">The folder wasn't made. Try again.</Alert> : null}
 *   onSubmit={save}
 * >
 *   <Field label="Name" error={nameError}><Input value={name} onChange={…} /></Field>
 * </FormDialog>
 */
export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  primary,
  cancelLabel,
  closeLabel,
  destructive,
  error,
  onSubmit,
  initialFocus,
}: FormDialogProps) {
  const wide = useMediaQuery(breakpointQueries.md);
  const formId = useId();
  const form = useRef<HTMLFormElement>(null);
  const saving = primary.loading ?? false;
  // Counts the submits, so the render that shows their errors can focus the first one.
  const [submits, setSubmits] = useState(0);

  useEffect(() => {
    if (submits === 0) return;
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [submits]);

  function close() {
    onOpenChange(false);
  }

  function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || (primary.disabled ?? false)) return;
    onSubmit(event);
    setSubmits((count) => count + 1);
  }

  const body = (
    // The actions sit apart from the fields, in the panel's footer, and submit this form by its id.
    <form id={formId} ref={form} noValidate onSubmit={submit}>
      <fieldset disabled={saving} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0 pb-1">
        {children}
      </fieldset>
    </form>
  );

  const actions = (
    <FormActions
      stretch={!wide}
      error={error}
      destructive={destructive}
      cancel={
        <Button variant="secondary" onClick={close}>
          {cancelLabel}
        </Button>
      }
      primary={
        <Button
          type="submit"
          form={formId}
          variant={primary.variant ?? "primary"}
          loading={saving}
          disabled={primary.disabled ?? false}
        >
          {primary.label}
        </Button>
      }
    />
  );

  const shared = {
    open,
    title,
    description,
    onClose: close,
    closeLabel,
    ...(initialFocus === undefined ? {} : { initialFocus }),
  };

  return wide ? (
    <Dialog {...shared} actions={actions} className="w-form">
      {body}
    </Dialog>
  ) : (
    <Drawer {...shared} placement="bottom" footer={actions}>
      {body}
    </Drawer>
  );
}
