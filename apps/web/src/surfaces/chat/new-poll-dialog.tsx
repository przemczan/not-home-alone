import {
  POLL_OPTION_MAX_LENGTH,
  POLL_OPTIONS_MAX,
  POLL_OPTIONS_MIN,
  POLL_QUESTION_MAX_LENGTH,
  pollKinds,
  problemTypes,
  type PollKind,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  FieldGroup,
  FormDialog,
  Icon,
  IconButton,
  Input,
  SegmentedControl,
  Switch,
  cn,
} from "@nothomealone/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { conversationQueryKey, usePostMessage } from "../../api/chat.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import {
  allowsSeveral,
  checkedPoll,
  emptyDraft,
  noErrors,
  rowAfter,
  type PollRow,
} from "./poll-draft.ts";
import { weekdayOf } from "./poll-option-text.ts";

const tooFewKeys = {
  text: "poll.form.needsOptions",
  days: "poll.form.needsDays",
  "days-with-times": "poll.form.needsTimes",
} as const satisfies Record<PollKind, string>;

/**
 * A new poll, in a FormDialog: its question, and 2 to 10 options of one kind. Enter in an option
 * goes to the next, adding it after the last, so a half-made poll isn't sent by accident. Rendered
 * only while open; it closes once the poll is posted.
 */
export function NewPollDialog({
  conversationId,
  onClose,
}: {
  readonly conversationId: string;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("chat");
  const queryClient = useQueryClient();
  const post = usePostMessage(conversationId);
  const [draft, setDraft] = useState(emptyDraft);
  const [errors, setErrors] = useState(noErrors);
  /** The row added last, whose first field takes the focus. */
  const [addedId, setAddedId] = useState<string | undefined>(undefined);
  const question = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const tooFewId = useId();
  const { kind } = draft;
  const rows = draft.rows[kind];
  const full = rows.length >= POLL_OPTIONS_MAX;
  const firstEmpty = rows.find(({ text, date }) => (kind === "text" ? text.trim() : date) === "");

  function setRows(next: readonly PollRow[]) {
    setDraft({ ...draft, rows: { ...draft.rows, [kind]: next } });
    setErrors({ ...noErrors, question: errors.question });
  }

  function add() {
    const row = rowAfter(rows.at(-1));
    setRows([...rows, row]);
    setAddedId(row.id);
  }

  function remove(id: string) {
    setRows(rows.filter((row) => row.id !== id));
    // Its button goes with it, and focus would fall out of the form.
    list.current?.focus();
  }

  function goToNext(event: KeyboardEvent<HTMLLIElement>) {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    if (!(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    const next = event.currentTarget.nextElementSibling;
    if (next !== null) next.querySelector("input")?.focus();
    else if (!full) add();
  }

  function submit() {
    const checked = checkedPoll(draft);
    if ("errors" in checked) {
      setErrors(checked.errors);
      return;
    }
    post.mutate(
      { text: checked.question, poll: checked.poll },
      {
        onSuccess: onClose,
        onError: (error) => {
          if (problemTypeOf(error) === problemTypes.conversationClosed) {
            void queryClient.invalidateQueries({ queryKey: conversationQueryKey(conversationId) });
          }
        },
      },
    );
  }

  return (
    <FormDialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={t("poll.new")}
      description={t("poll.form.hint")}
      primary={{ label: t("poll.form.send"), loading: post.isPending }}
      cancelLabel={t("dialog.cancel")}
      closeLabel={t("dialog.close")}
      initialFocus={question}
      error={
        post.isError ? (
          <Alert tone="danger">
            {problemTypeOf(post.error) === problemTypes.conversationClosed
              ? t("composer.closedNow")
              : t(commonErrorKey(post.error), { ns: "common" })}
          </Alert>
        ) : null
      }
      onSubmit={submit}
    >
      <Input
        ref={question}
        label={t("poll.form.question")}
        autoComplete="off"
        maxLength={POLL_QUESTION_MAX_LENGTH}
        value={draft.question}
        error={errors.question ? t("poll.form.needsQuestion") : undefined}
        onChange={(event) => {
          setDraft({ ...draft, question: event.target.value });
          setErrors({ ...errors, question: false });
        }}
      />
      <FieldGroup legend={t("poll.form.options")}>
        <SegmentedControl
          aria-label={t("poll.form.kind")}
          className="self-start"
          options={pollKinds.map((value) => ({ value, label: t(`poll.form.kinds.${value}`) }))}
          value={kind}
          onChange={(value) => {
            const picked = pollKinds.find((candidate) => candidate === value);
            if (picked === undefined) return;
            setDraft({ ...draft, kind: picked });
            setErrors({ ...noErrors, question: errors.question });
            setAddedId(undefined);
          }}
        />
        {kind === "text" ? null : (
          <p className="m-0 type-body-sm text-subtle-foreground">{t("poll.form.order")}</p>
        )}
        <ul
          ref={list}
          tabIndex={-1}
          aria-label={t("poll.form.options")}
          className="m-0 flex list-none flex-col gap-2 p-0 outline-none"
        >
          {rows.map((row, index) => (
            <PollRowFields
              key={row.id}
              kind={kind}
              row={row}
              number={index + 1}
              autoFocus={row.id === addedId}
              error={errors.rows.get(row.id)}
              {...(errors.tooFew && row === firstEmpty ? { tooFewId } : {})}
              onChange={(changed) => {
                setRows(rows.map((other) => (other.id === row.id ? changed : other)));
              }}
              onKeyDown={goToNext}
              {...(rows.length > POLL_OPTIONS_MIN
                ? {
                    onRemove: () => {
                      remove(row.id);
                    },
                  }
                : {})}
            />
          ))}
        </ul>
        {errors.tooFew ? (
          <p id={tooFewId} className="m-0 type-caption text-destructive-text">
            {t(tooFewKeys[kind])}
          </p>
        ) : null}
        {full ? (
          <p className="m-0 type-body-sm text-subtle-foreground">
            {t("poll.form.full", { max: POLL_OPTIONS_MAX })}
          </p>
        ) : (
          <Button
            variant="ghost"
            // Its icon lines up with the fields above.
            className="-ml-2.5 self-start"
            iconLeft={<Icon name="plus" size={16} />}
            onClick={add}
          >
            {t(`poll.form.add.${kind}`)}
          </Button>
        )}
      </FieldGroup>
      <div className="mt-2 border-0 border-t border-solid border-border pt-4">
        <Switch
          label={t("poll.form.several")}
          description={t("poll.form.severalHint")}
          checked={allowsSeveral(draft)}
          onChange={(several) => {
            setDraft({ ...draft, several });
          }}
        />
      </div>
    </FormDialog>
  );
}

/** One option's fields by the poll's kind, with Remove when it may go, and its error under them. */
function PollRowFields({
  kind,
  row,
  number,
  autoFocus,
  error,
  tooFewId,
  onChange,
  onKeyDown,
  onRemove,
}: {
  readonly kind: PollKind;
  readonly row: PollRow;
  /** Its place in the list, from 1. */
  readonly number: number;
  readonly autoFocus: boolean;
  readonly error: "twice" | "needsDayAndTime" | undefined;
  /** The id of the message that options are missing, on the row to fill in first. */
  readonly tooFewId?: string;
  readonly onChange: (row: PollRow) => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLLIElement>) => void;
  readonly onRemove?: () => void;
}) {
  const { t, i18n } = useTranslation("chat");
  const errorId = useId();
  const wiring = (missing: boolean) => ({
    "aria-describedby": error === undefined ? tooFewId : errorId,
    "aria-invalid": (error === undefined ? tooFewId !== undefined : missing) ? true : undefined,
  });
  const withTime = kind === "days-with-times";
  // On a phone a day, its time and Remove share the row, so the two fields split what is left,
  // the day a little wider, as its year is cut off otherwise.
  const shrinks = withTime && "min-w-0 px-2 md:px-2.5";
  return (
    <li onKeyDown={onKeyDown}>
      <div className="flex items-center gap-1.5 md:gap-2">
        {kind === "text" ? (
          <Input
            aria-label={t("poll.form.option", { number })}
            placeholder={t("poll.form.option", { number })}
            autoComplete="off"
            autoFocus={autoFocus}
            maxLength={POLL_OPTION_MAX_LENGTH}
            className="flex-1"
            value={row.text}
            {...wiring(true)}
            onChange={(event) => {
              onChange({ ...row, text: event.target.value });
            }}
          />
        ) : (
          <>
            <Input
              type="date"
              aria-label={t("poll.form.day", { number })}
              autoFocus={autoFocus}
              className={cn("w-field-md", shrinks, withTime && "flex-8 md:flex-none")}
              value={row.date}
              {...wiring(error === "twice" || row.date === "")}
              onChange={(event) => {
                onChange({ ...row, date: event.target.value });
              }}
            />
            {withTime ? (
              <Input
                type="time"
                aria-label={t("poll.form.time", { number })}
                className={cn("w-field-sm", shrinks, "flex-7 md:flex-none")}
                value={row.time}
                {...wiring(error === "twice" || row.time === "")}
                onChange={(event) => {
                  onChange({ ...row, time: event.target.value });
                }}
              />
            ) : null}
            <span
              className={cn(
                "min-w-0 flex-1 type-body-sm text-muted-foreground",
                withTime && "hidden md:block",
              )}
            >
              {weekdayOf(row.date, i18n.language)}
            </span>
          </>
        )}
        {onRemove === undefined ? null : (
          <IconButton
            variant="ghost"
            label={t("poll.form.remove", { number })}
            icon={<Icon name="x" size={16} />}
            className="-mr-2 flex-none"
            onClick={onRemove}
          />
        )}
      </div>
      {error === undefined ? null : (
        <p id={errorId} className="m-0 mt-1.5 type-caption text-destructive-text">
          {t(`poll.form.${error}`)}
        </p>
      )}
    </li>
  );
}
