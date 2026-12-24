import {
  OUTSIDE_CALENDAR_NAME_MAX_LENGTH,
  problemTypes,
  type OutsideCalendar,
  type OutsideCalendarColour,
} from "@nothomealone/contracts";
import {
  Alert,
  breakpointQueries,
  FormDialog,
  Icon,
  Input,
  RadioGroup,
  useMediaQuery,
  type FormDialogProps,
} from "@nothomealone/design-system";
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { useAddOutsideCalendar, useChangeOutsideCalendar } from "../../api/calendar.ts";
import { problemTypeOf } from "../../shell/errors.ts";
import { ColourField } from "../../shell/profile/colour-field.tsx";
import { OutsideCalendarCard } from "./outside-calendar-parts.tsx";
import { useRefusalText } from "./use-refusal-text.ts";

/*
 * The forms of an outside calendar (docs/calendar/spec.md › Outside calendars). Render each only
 * while it is open: its state, the link above all, is gone as soon as it closes.
 */

const defaultColour: OutsideCalendarColour = "teal";

/** A FormDialog that is open for as long as it is rendered. */
function OpenForm({
  onClose,
  ...form
}: Omit<FormDialogProps, "open" | "onOpenChange" | "cancelLabel" | "closeLabel"> & {
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("calendar");
  return (
    <FormDialog
      {...form}
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      cancelLabel={t("feed.cancel")}
      closeLabel={t("event.close")}
    />
  );
}

/** A text a form can't go without, as typed; its error shows on submit and clears on typing. */
function useRequiredText(initial: string, missing: string) {
  const [value, setValue] = useState(initial);
  const [checked, setChecked] = useState(false);
  const trimmed = value.trim();
  return {
    value,
    trimmed,
    error: checked && trimmed === "" ? missing : undefined,
    /** Shows the error when it is empty; true when it isn't. */
    check(): boolean {
      setChecked(true);
      return trimmed !== "";
    },
    change(next: string) {
      setValue(next);
      setChecked(false);
    },
  };
}
type RequiredText = ReturnType<typeof useRequiredText>;

function useNameText(initial: string): RequiredText {
  const { t } = useTranslation("calendar");
  return useRequiredText(initial, t("outside.form.nameMissing"));
}

function useLinkText(): RequiredText {
  const { t } = useTranslation("calendar");
  return useRequiredText("", t("outside.form.linkMissing"));
}

function NameField({ name }: { readonly name: RequiredText }) {
  const { t } = useTranslation("calendar");
  return (
    <Input
      label={t("outside.form.name")}
      autoComplete="off"
      maxLength={OUTSIDE_CALENDAR_NAME_MAX_LENGTH}
      value={name.value}
      error={name.error}
      onChange={(event) => {
        name.change(event.target.value);
      }}
    />
  );
}

/**
 * The iCal link, always typed anew, over a line saying it is kept secret. A link the server refused
 * shows its error here and takes focus.
 */
function LinkField({
  link,
  refused,
  secret,
  inputRef,
}: {
  readonly link: RequiredText;
  readonly refused: boolean;
  /** What is said about the link staying secret. */
  readonly secret: string;
  readonly inputRef: RefObject<HTMLInputElement | null>;
}) {
  const { t } = useTranslation("calendar");
  const secretId = useId();
  useEffect(() => {
    if (refused) inputRef.current?.focus();
  }, [refused, inputRef]);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Input
        ref={inputRef}
        type="url"
        label={t("outside.form.link")}
        placeholder={t("outside.form.linkPlaceholder")}
        hint={t("outside.form.linkHint")}
        error={refused ? t("outside.refused.link") : link.error}
        aria-describedby={secretId}
        autoComplete="off"
        spellCheck={false}
        value={link.value}
        onChange={(event) => {
          link.change(event.target.value);
        }}
      />
      <p id={secretId} className="m-0 flex items-start gap-1.5 type-caption text-subtle-foreground">
        <Icon name="lock" size={14} className="mt-0.5 flex-none" />
        {secret}
      </p>
    </div>
  );
}

function isLinkRefused(error: unknown): boolean {
  return problemTypeOf(error) === problemTypes.outsideCalendarLinkNotAllowed;
}

/** Why the server refused the form, above its actions; a refused link shows at its field instead. */
function useRefusal(error: Error | null): ReactNode {
  const { t } = useTranslation("calendar");
  const refusalText = useRefusalText();
  if (error === null || isLinkRefused(error)) return null;
  const tooMany = problemTypeOf(error) === problemTypes.tooManyOutsideCalendars;
  return (
    <Alert tone="danger" {...(tooMany ? { title: t("outside.refused.tooManyTitle") } : {})}>
      {refusalText(error)}
    </Alert>
  );
}

/** Adds an outside calendar: its link first, as the member came with it. */
export function AddOutsideCalendarForm({
  onClose,
  onAdded,
}: {
  readonly onClose: () => void;
  readonly onAdded: (calendar: OutsideCalendar) => void;
}) {
  const { t } = useTranslation("calendar");
  const wide = useMediaQuery(breakpointQueries.md);
  const add = useAddOutsideCalendar();
  const refusal = useRefusal(add.error);
  const linkInput = useRef<HTMLInputElement>(null);
  const link = useLinkText();
  const name = useNameText("");
  const [colour, setColour] = useState(defaultColour);
  const [onlyMe, setOnlyMe] = useState(false);

  function submit() {
    // Both, so that every mistake shows at once.
    const complete = [link.check(), name.check()].every(Boolean);
    if (!complete) return;
    add.mutate(
      { link: link.trimmed, name: name.trimmed, colour, private: onlyMe },
      { onSuccess: onAdded },
    );
  }

  return (
    <OpenForm
      onClose={onClose}
      title={t("outside.add")}
      primary={{ label: t("outside.form.add"), loading: add.isPending }}
      initialFocus={linkInput}
      error={refusal}
      onSubmit={submit}
    >
      <LinkField
        link={link}
        refused={isLinkRefused(add.error)}
        secret={t("outside.form.linkSecret")}
        inputRef={linkInput}
      />
      <NameField name={name} />
      <ColourField value={colour} onChange={setColour} />
      <RadioGroup
        label={t("outside.form.whoSees")}
        variant="card"
        direction={wide ? "row" : "column"}
        value={onlyMe ? "only-me" : "family"}
        onChange={(value) => {
          setOnlyMe(value === "only-me");
        }}
        options={[
          {
            value: "family",
            label: t("outside.form.family"),
            description: t("outside.form.familyHint"),
          },
          {
            value: "only-me",
            label: t("outside.form.onlyMe"),
            description: t("outside.form.onlyMeHint"),
          },
        ]}
      />
    </OpenForm>
  );
}

/** Changes an outside calendar's name and colour, for everyone who sees it. */
export function EditOutsideCalendarForm({
  calendar,
  onClose,
  onSaved,
}: {
  readonly calendar: OutsideCalendar;
  readonly onClose: () => void;
  readonly onSaved: (calendar: OutsideCalendar) => void;
}) {
  const { t } = useTranslation("calendar");
  const change = useChangeOutsideCalendar(calendar.id);
  const refusal = useRefusal(change.error);
  const name = useNameText(calendar.name);
  const [colour, setColour] = useState(calendar.colour);

  function submit() {
    if (!name.check()) return;
    // Nothing changed: nothing to send.
    if (name.trimmed === calendar.name && colour === calendar.colour) {
      onClose();
      return;
    }
    change.mutate({ name: name.trimmed, colour }, { onSuccess: onSaved });
  }

  return (
    <OpenForm
      onClose={onClose}
      title={t("outside.panel.edit")}
      primary={{ label: t("outside.form.save"), loading: change.isPending }}
      error={refusal}
      onSubmit={submit}
    >
      <NameField name={name} />
      <ColourField value={colour} onChange={setColour} />
      <p className="m-0 type-body-sm text-muted-foreground">
        {calendar.private ? t("outside.form.changesForYou") : t("outside.form.changesForFamily")}
      </p>
    </OpenForm>
  );
}

/** Gives an outside calendar a new link; the one it has is never shown, not even in part. */
export function ReplaceLinkForm({
  calendar,
  onClose,
  onReplaced,
}: {
  readonly calendar: OutsideCalendar;
  readonly onClose: () => void;
  readonly onReplaced: (calendar: OutsideCalendar) => void;
}) {
  const { t } = useTranslation("calendar");
  const change = useChangeOutsideCalendar(calendar.id);
  const refusal = useRefusal(change.error);
  const linkInput = useRef<HTMLInputElement>(null);
  const link = useLinkText();

  function submit() {
    if (!link.check()) return;
    change.mutate({ link: link.trimmed }, { onSuccess: onReplaced });
  }

  return (
    <OpenForm
      onClose={onClose}
      title={t("outside.panel.replaceLink")}
      primary={{ label: t("outside.panel.replaceLink"), loading: change.isPending }}
      initialFocus={linkInput}
      error={refusal}
      onSubmit={submit}
    >
      <OutsideCalendarCard name={calendar.name} colour={calendar.colour}>
        {t("outside.form.replaceHint")}
      </OutsideCalendarCard>
      <LinkField
        link={link}
        refused={isLinkRefused(change.error)}
        secret={t("outside.form.replaceSecret")}
        inputRef={linkInput}
      />
    </OpenForm>
  );
}
