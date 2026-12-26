import {
  EVENT_TITLE_MAX_LENGTH,
  ITEM_NAME_MAX_LENGTH,
  TASK_TITLE_MAX_LENGTH,
  UNIT_KEYS,
  type ShoppingList,
} from "@nothomealone/contracts";
import { Field, FieldRow, Input, Select, Switch } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useTaskAssignees } from "../../../api/tasks.ts";
import { unitOptions } from "../../../shell/item-amount.ts";
import {
  asksForLastDay,
  fieldErrorsOf,
  unclearPersonOf,
  withStart,
  type Draft,
  type EventDraft,
  type ShoppingItemDraft,
  type TaskDraft,
} from "./drafts.ts";
import { ParticipantChips } from "./person-chips.tsx";
import { listFor } from "./use-lists-to-add-to.ts";

interface FieldsProps<OneDraft extends Draft> {
  readonly draft: OneDraft;
  readonly onChange: (draft: OneDraft) => void;
}

/** The first field, which takes the focus as the member opens the form. */
function TitleField({
  label,
  value,
  maxLength,
  error,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly maxLength: number;
  readonly error: string | undefined;
  readonly onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <Input
      autoFocus
      label={label}
      autoComplete="off"
      maxLength={maxLength}
      error={error === undefined ? undefined : t(error)}
      value={value}
      onChange={(event) => {
        onChange(event.target.value);
      }}
    />
  );
}

function EventFields({ draft, onChange }: FieldsProps<EventDraft>) {
  const { t } = useTranslation();
  const errors = fieldErrorsOf(draft);
  const startError = errors.start === undefined ? undefined : t(errors.start);
  const endError = errors.end === undefined ? undefined : t(errors.end);
  return (
    <>
      <TitleField
        label={t("justSayIt.fields.title")}
        value={draft.title}
        maxLength={EVENT_TITLE_MAX_LENGTH}
        error={errors.title}
        onChange={(title) => {
          onChange({ ...draft, title });
        }}
      />
      <Switch
        label={t("calendar:form.allDay")}
        checked={draft.allDay}
        onChange={(allDay) => {
          onChange({ ...draft, allDay, showsLastDay: draft.showsLastDay || allDay });
        }}
      />
      <FieldRow>
        <Field label={t("justSayIt.fields.date")} width="md" error={startError}>
          <Input
            type="date"
            value={draft.startDate}
            onChange={(event) => {
              onChange(withStart(draft, { startDate: event.target.value }));
            }}
          />
        </Field>
        {asksForLastDay(draft) ? (
          <Field
            label={t("justSayIt.fields.lastDay")}
            width="md"
            error={draft.allDay ? endError : undefined}
          >
            <Input
              type="date"
              min={draft.startDate}
              value={draft.endDate}
              onChange={(event) => {
                onChange({ ...draft, endDate: event.target.value });
              }}
            />
          </Field>
        ) : null}
      </FieldRow>
      {draft.allDay ? null : (
        <FieldRow>
          <Field label={t("calendar:form.startTime")} width="sm">
            <Input
              type="time"
              aria-invalid={draft.startTime === "" ? true : undefined}
              value={draft.startTime}
              onChange={(event) => {
                onChange(withStart(draft, { startTime: event.target.value }));
              }}
            />
          </Field>
          <Field label={t("calendar:form.endTime")} width="sm" error={endError}>
            <Input
              type="time"
              value={draft.endTime}
              onChange={(event) => {
                onChange({ ...draft, endTime: event.target.value });
              }}
            />
          </Field>
        </FieldRow>
      )}
      <ParticipantChips
        people={draft.people}
        onChange={(people) => {
          onChange({ ...draft, people });
        }}
      />
    </>
  );
}

export function ListField({
  draft,
  lists,
  onChange,
}: FieldsProps<ShoppingItemDraft> & { readonly lists: readonly ShoppingList[] }) {
  const { t } = useTranslation();
  const listId = listFor(draft, lists)?.id ?? "";
  return (
    <Field label={t("justSayIt.fields.list")}>
      <Select
        placeholder={t("justSayIt.fields.chooseList")}
        aria-invalid={listId === "" ? true : undefined}
        options={lists.map(({ id, name }) => ({ value: id, label: name }))}
        value={listId}
        onChange={(chosen) => {
          onChange({ ...draft, listId: chosen });
        }}
      />
    </Field>
  );
}

function ShoppingItemFields({ draft, onChange }: FieldsProps<ShoppingItemDraft>) {
  const { t } = useTranslation();
  const { t: tList } = useTranslation("shopping-list");
  const errors = fieldErrorsOf(draft);
  return (
    <>
      <TitleField
        label={t("justSayIt.fields.name")}
        value={draft.name}
        maxLength={ITEM_NAME_MAX_LENGTH}
        error={errors.title}
        onChange={(name) => {
          onChange({ ...draft, name });
        }}
      />
      <FieldRow>
        <Field
          label={t("justSayIt.fields.amount")}
          width="xs"
          error={errors.quantity === undefined ? undefined : t(errors.quantity)}
        >
          <Input
            autoComplete="off"
            inputMode="decimal"
            value={draft.quantity}
            onChange={(event) => {
              onChange({ ...draft, quantity: event.target.value });
            }}
          />
        </Field>
        <Field label={tList("item.unit")} width="sm">
          <Select
            options={unitOptions(tList, UNIT_KEYS)}
            value={draft.unit ?? ""}
            onChange={(value) => {
              onChange({ ...draft, unit: UNIT_KEYS.find((key) => key === value) ?? null });
            }}
          />
        </Field>
      </FieldRow>
    </>
  );
}

function AssigneeField({ draft, onChange }: FieldsProps<TaskDraft>) {
  const { t } = useTranslation();
  const query = useTaskAssignees();
  const { person } = draft;
  const people = (query.data?.assignees ?? []).map(({ memberId, displayName }) => ({
    value: memberId,
    label: displayName,
  }));
  // Someone named who may not be given tasks stays shown, never someone else in their place.
  if (person !== null && !people.some(({ value }) => value === person.memberId)) {
    people.push({ value: person.memberId ?? "", label: person.name });
  }
  return (
    <Field
      label={t("justSayIt.fields.who")}
      error={query.isError ? t("justSayIt.peopleFailed") : undefined}
    >
      <Select
        options={[{ value: "", label: t("justSayIt.anyone") }, ...people]}
        value={person?.memberId ?? ""}
        onChange={(memberId) => {
          const chosen = people.find(({ value }) => value === memberId);
          onChange({
            ...draft,
            person: chosen === undefined ? null : { name: chosen.label, memberId },
          });
        }}
      />
    </Field>
  );
}

function TaskFields({ draft, onChange }: FieldsProps<TaskDraft>) {
  const { t } = useTranslation();
  return (
    <>
      <TitleField
        label={t("justSayIt.fields.title")}
        value={draft.title}
        maxLength={TASK_TITLE_MAX_LENGTH}
        error={fieldErrorsOf(draft).title}
        onChange={(title) => {
          onChange({ ...draft, title });
        }}
      />
      <FieldRow>
        <Field label={t("tasks:form.dueDate")} width="md">
          <Input
            type="date"
            value={draft.dueDate}
            onChange={(event) => {
              onChange({ ...draft, dueDate: event.target.value });
            }}
          />
        </Field>
        <Field label={t("tasks:form.dueTime")} width="sm">
          <Input
            type="time"
            disabled={draft.dueDate === ""}
            value={draft.dueDate === "" ? "" : draft.dueTime}
            onChange={(event) => {
              onChange({ ...draft, dueTime: event.target.value });
            }}
          />
        </Field>
      </FieldRow>
      {/* While a name is unclear, the question above asks who instead. */}
      {unclearPersonOf(draft) === undefined ? (
        <AssigneeField draft={draft} onChange={onChange} />
      ) : null}
    </>
  );
}

/** The fields the member may change of a suggestion, by its kind. */
export function DraftFields({ draft, onChange }: FieldsProps<Draft>) {
  switch (draft.kind) {
    case "event":
      return <EventFields draft={draft} onChange={onChange} />;
    case "shopping-item":
      return <ShoppingItemFields draft={draft} onChange={onChange} />;
    default:
      return <TaskFields draft={draft} onChange={onChange} />;
  }
}
