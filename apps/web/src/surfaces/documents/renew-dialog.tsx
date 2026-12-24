import type { FamilyDocument } from "@nothomealone/contracts";
import { Alert, FormDialog } from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useDocument, useRenewDocument } from "../../api/documents.ts";
import { useOnline } from "../../shell/use-online.ts";
import { DateField } from "./date-field.tsx";
import { OfflineNote, SaveError } from "./document-form.tsx";
import { longDay } from "./document-parts.tsx";
import { FilesField } from "./files-field.tsx";
import { isChangedSince, unsupportedFileId } from "./save-errors.ts";
import { UnsavedDialog, useUnsavedGuard } from "./unsaved-guard.tsx";
import { useDocumentFiles } from "./use-document-files.ts";
import { useMemberToday } from "./use-member-today.ts";
import { useOtherEditor } from "./use-people.ts";

/** What is wrong with the new date, or undefined for one the document can be renewed until. */
function dateError(
  date: string,
  incomplete: boolean,
  now: string | null,
  t: TFunction<"documents">,
  language: string,
): string | undefined {
  if (incomplete) return t("form.badDate");
  if (date === "") return t("renewal.needsDate");
  return now !== null && date <= now
    ? t("renewal.notLater", { date: longDay(now, language) })
    : undefined;
}

/**
 * Renews a document: a new date, later than the one it has, and new files; the old ones stay as an
 * earlier version. Saved by someone else meanwhile, the form says so, takes the newer document and
 * keeps what was picked, so sending it again renews that one.
 */
export function RenewDialog({
  document,
  onRenewed,
  onClose,
}: {
  readonly document: FamilyDocument;
  readonly onRenewed: (renewed: FamilyDocument) => void;
  readonly onClose: () => void;
}) {
  const { t, i18n } = useTranslation("documents");
  const online = useOnline();
  const today = useMemberToday();
  const [base, setBase] = useState(document);
  const [changedMeanwhile, setChangedMeanwhile] = useState(false);
  const [date, setDate] = useState("");
  const [incomplete, setIncomplete] = useState(false);
  const [checked, setChecked] = useState(false);
  const files = useDocumentFiles();
  const renew = useRenewDocument(document.id);
  const current = useDocument(document.id);
  const otherEditor = useOtherEditor(base);
  const guard = useUnsavedGuard(date !== "" || files.changed, onClose);
  const wrongDate = dateError(date, incomplete, base.expiresOn, t, i18n.language);

  async function followSaved() {
    const { data, isSuccess } = await current.refetch();
    if (!isSuccess) return;
    setBase(data);
    setChangedMeanwhile(true);
    renew.reset();
  }

  function submit() {
    setChecked(true);
    setChangedMeanwhile(false);
    if (wrongDate !== undefined || files.count === 0 || !files.ready) return;
    renew.mutate(
      { expiresOn: date, fileIds: files.fileIds, baseVersion: base.version },
      {
        onSuccess: (renewed) => {
          guard.release();
          onRenewed(renewed);
        },
        onError: (error) => {
          if (isChangedSince(error)) void followSaved();
          const refused = unsupportedFileId(error);
          if (refused !== undefined) files.refuse(refused);
        },
      },
    );
  }

  return (
    <>
      <FormDialog
        open={!guard.asking}
        onOpenChange={(open) => {
          if (!open) guard.close();
        }}
        title={t("renewal.title", { title: base.title })}
        primary={{
          label: t("renewal.submit"),
          loading: renew.isPending,
          disabled: !online || !files.ready,
        }}
        cancelLabel={t("form.cancel")}
        closeLabel={t("form.close")}
        error={
          changedMeanwhile ? (
            <Alert tone="warning">
              {otherEditor === undefined
                ? t("conflict.titleUnknown")
                : t("conflict.title", { name: otherEditor })}
            </Alert>
          ) : (
            <SaveError error={isChangedSince(renew.error) ? current.error : renew.error} />
          )
        }
        onSubmit={submit}
      >
        <DateField
          label={t("renewal.newDate")}
          hint={
            base.expiresOn === null
              ? t("renewal.noDateNow")
              : t("renewal.now", { date: longDay(base.expiresOn, i18n.language) })
          }
          error={checked ? wrongDate : undefined}
          value={date}
          today={today}
          onChange={setDate}
          onIncomplete={setIncomplete}
        />
        <FilesField
          label={t("renewal.newFiles")}
          files={files}
          checked={checked}
          disabled={guard.asking || renew.isPending}
        />
        <Alert tone="neutral">{t("renewal.hint")}</Alert>
        <OfflineNote online={online} />
      </FormDialog>
      <UnsavedDialog guard={guard} />
    </>
  );
}
