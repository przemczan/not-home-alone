import {
  DOCUMENT_REMINDERS_MAX,
  documentReminderChoices,
  type DocumentReminderChoice,
  type FamilyDocument,
} from "@nothomealone/contracts";
import { FormDialog, Icon, Tag } from "@nothomealone/design-system";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useChangeDocumentReminders } from "../../api/documents.ts";
import { useOnline } from "../../shell/use-online.ts";
import { OfflineNote, SaveError } from "./document-form.tsx";
import { longDay } from "./document-parts.tsx";
import { MemberChecks, PersonAvatar, withPicked } from "./member-checks.tsx";
import type { People } from "./use-people.ts";

/** When a document reminds before its date, up to five times, and whom besides its owner. */
export function RemindersDialog({
  document,
  expiresOn,
  people,
  onSaved,
  onClose,
}: {
  readonly document: FamilyDocument;
  /** Its date; one without a date reminds nobody, so its reminders aren't offered. */
  readonly expiresOn: string;
  readonly people: People;
  readonly onSaved: () => void;
  readonly onClose: () => void;
}) {
  const { t, i18n } = useTranslation("documents");
  const online = useOnline();
  const whenId = useId();
  const change = useChangeDocumentReminders(document.id);
  const [reminders, setReminders] = useState<readonly DocumentReminderChoice[]>(document.reminders);
  const [picked, setPicked] = useState<readonly string[]>(document.remindedMemberIds);
  const owner = people.person(document.ownerId);
  const members = withPicked(
    people.seers(document).filter((member) => member.id !== document.ownerId),
    document.remindedMemberIds,
    people.person,
  );

  function toggle(choice: DocumentReminderChoice) {
    setReminders((current) => {
      if (current.includes(choice)) return current.filter((other) => other !== choice);
      return current.length < DOCUMENT_REMINDERS_MAX ? [...current, choice] : current;
    });
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("reminders.title")}
      description={t("reminders.before", { date: longDay(expiresOn, i18n.language) })}
      primary={{ label: t("reminders.save"), loading: change.isPending, disabled: !online }}
      cancelLabel={t("form.cancel")}
      closeLabel={t("form.close")}
      error={<SaveError error={change.error} />}
      onSubmit={() => {
        change.mutate(
          { reminders: [...reminders], remindedMemberIds: [...picked] },
          { onSuccess: onSaved },
        );
      }}
    >
      <div role="group" aria-labelledby={whenId} className="flex flex-col gap-2">
        <span id={whenId} className="type-label">
          {t("reminders.when")}
        </span>
        <div className="flex flex-wrap gap-2">
          {documentReminderChoices.map((choice) => {
            const selected = reminders.includes(choice);
            return (
              <Tag
                key={choice}
                selected={selected}
                icon={selected ? <Icon name="check" size={14} /> : undefined}
                onClick={() => {
                  toggle(choice);
                }}
              >
                {t(`reminders.choices.${choice}`)}
              </Tag>
            );
          })}
        </div>
        <p role="status" className="m-0 type-body-sm text-muted-foreground">
          {t("reminders.picked", { count: reminders.length, max: DOCUMENT_REMINDERS_MAX })}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <span className="type-label">{t("reminders.who")}</span>
        {owner.removed ? null : (
          <div className="flex items-center gap-3 rounded-md border border-solid border-border px-3 py-2">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="type-body">{owner.isYou ? t("sees.you") : owner.name}</span>
              {owner.isYou ? (
                <span className="type-body-sm text-muted-foreground">{t("reminders.always")}</span>
              ) : null}
            </span>
            <PersonAvatar person={owner} />
          </div>
        )}
        {members.length > 0 ? (
          <MemberChecks
            label={t("reminders.who")}
            members={members}
            picked={picked}
            onChange={setPicked}
          />
        ) : null}
        <p className="m-0 type-body-sm text-muted-foreground">
          {t(document.sharing === "private" ? "reminders.nobodyElse" : "reminders.onlySeers")}
        </p>
      </div>
      <OfflineNote online={online} />
    </FormDialog>
  );
}
