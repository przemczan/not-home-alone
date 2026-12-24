import {
  DOCUMENT_FILES_MAX,
  DOCUMENT_NOTE_MAX_LENGTH,
  DOCUMENT_TITLE_MAX_LENGTH,
  documentCategories,
  type FamilyDocument,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Field,
  FormDialog,
  Input,
  Select,
  Textarea,
} from "@nothomealone/design-system";
import { useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { useAddDocument, useDocument, useSaveDocument } from "../../api/documents.ts";
import { useOnline } from "../../shell/use-online.ts";
import { ConflictDialog } from "./conflict-dialog.tsx";
import { DateField } from "./date-field.tsx";
import {
  draftOf,
  emptyDraft,
  rebaseDraft,
  sameDraft,
  type DocumentDraft,
} from "./document-draft.ts";
import { FilesField } from "./files-field.tsx";
import { isChangedSince, saveErrorText, unsupportedFileId } from "./save-errors.ts";
import { UnsavedDialog, useUnsavedGuard } from "./unsaved-guard.tsx";
import { useDocumentFiles, type DocumentFiles } from "./use-document-files.ts";
import { useMemberToday } from "./use-member-today.ts";

/** What the member typed, and whether it can be saved as it is. */
function useDraft(started: DocumentDraft) {
  const [draft, setDraft] = useState(started);
  const [dateIncomplete, setDateIncomplete] = useState(false);
  const [checked, setChecked] = useState(false);
  return {
    draft,
    setDraft,
    dateIncomplete,
    setDateIncomplete,
    checked,
    /** Shows what is wrong from now; answers whether nothing is. */
    check: (files: DocumentFiles): boolean => {
      setChecked(true);
      const fileCountAllowed = files.count > 0 && files.count <= DOCUMENT_FILES_MAX;
      return draft.title.trim() !== "" && !dateIncomplete && fileCountAllowed && files.ready;
    },
  };
}

type DraftState = ReturnType<typeof useDraft>;

/** The draft's fields as they are sent. */
function contentOf(draft: DocumentDraft) {
  return {
    title: draft.title.trim(),
    category: draft.category,
    note: draft.note.trim(),
    expiresOn: draft.expiresOn === "" ? null : draft.expiresOn,
  };
}

/** Adds a document in a form dialog; closing it with something typed or picked asks first. */
export function NewDocumentForm({
  onAdded,
  onClose,
}: {
  readonly onAdded: (document: FamilyDocument) => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("documents");
  const online = useOnline();
  const state = useDraft(emptyDraft);
  const files = useDocumentFiles();
  const add = useAddDocument();
  const titleInput = useRef<HTMLInputElement>(null);
  const guard = useUnsavedGuard(!sameDraft(state.draft, emptyDraft) || files.changed, onClose);

  function submit() {
    if (!state.check(files)) return;
    add.mutate(
      { ...contentOf(state.draft), fileIds: files.fileIds },
      {
        onSuccess: (added) => {
          guard.release();
          onAdded(added);
        },
        onError: (error) => {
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
        title={t("form.newTitle")}
        description={t("form.onlyYou")}
        primary={{
          label: t("form.add"),
          loading: add.isPending,
          disabled: !online || !files.ready,
        }}
        cancelLabel={t("form.cancel")}
        closeLabel={t("form.close")}
        error={<SaveError error={add.error} />}
        onSubmit={submit}
        initialFocus={titleInput}
      >
        <DocumentFields
          state={state}
          files={files}
          titleInput={titleInput}
          dropDisabled={guard.asking || add.isPending}
        />
        <OfflineNote online={online} />
      </FormDialog>
      <UnsavedDialog guard={guard} />
    </>
  );
}

/**
 * Edits a document in a form dialog. Someone else saving it meanwhile is never overwritten without
 * a word: the member's own changes move onto the newer document, and they pick whose stays.
 */
export function EditDocumentForm({
  document,
  onSaved,
  onRenew,
  onClose,
}: {
  readonly document: FamilyDocument;
  readonly onSaved: () => void;
  /** Goes to Renew instead, which keeps the old files. */
  readonly onRenew: () => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("documents");
  const online = useOnline();
  // What the form started from, as the page's own copy moves on with live updates.
  const [base, setBase] = useState(document);
  const state = useDraft(draftOf(document));
  const files = useDocumentFiles(document.files);
  const save = useSaveDocument(document.id);
  const current = useDocument(document.id);
  const [conflict, setConflict] = useState<FamilyDocument | undefined>(undefined);
  const [renewing, setRenewing] = useState(false);
  const typed = !sameDraft(state.draft, draftOf(base));
  const guard = useUnsavedGuard(typed || files.changed, renewing ? onRenew : onClose);

  async function followSaved() {
    const { data, isSuccess } = await current.refetch();
    // Gone since, the page says so in place of the form; any other error shows on the form.
    if (!isSuccess) {
      setConflict(undefined);
      return;
    }
    state.setDraft((draft) => rebaseDraft(draft, draftOf(base), draftOf(data)));
    files.rebase(base.files, data.files);
    setBase(data);
    setConflict(data);
    save.reset();
  }

  function submit() {
    if (!state.check(files)) {
      setConflict(undefined);
      return;
    }
    save.mutate(
      { ...contentOf(state.draft), fileIds: files.fileIds, baseVersion: base.version },
      {
        onSuccess: () => {
          guard.release();
          onSaved();
        },
        onError: (error) => {
          if (isChangedSince(error)) {
            void followSaved();
            return;
          }
          setConflict(undefined);
          const refused = unsupportedFileId(error);
          if (refused !== undefined) files.refuse(refused);
        },
      },
    );
  }

  function renewInstead() {
    // The old files Renew keeps by itself; only what would be lost is asked about.
    if (!typed && files.entries.every((entry) => entry.kind === "stored")) {
      guard.release();
      onRenew();
      return;
    }
    setRenewing(true);
    guard.close();
  }

  return (
    <>
      <FormDialog
        open={!guard.asking && conflict === undefined}
        onOpenChange={(open) => {
          if (open) return;
          setRenewing(false);
          guard.close();
        }}
        title={t("form.editTitle", { title: base.title })}
        primary={{
          label:
            files.removedCount > 0
              ? t("form.saveAndDelete", { count: files.removedCount })
              : t("form.save"),
          loading: save.isPending,
          disabled: !online || !files.ready,
        }}
        cancelLabel={t("form.cancel")}
        closeLabel={t("form.close")}
        // Changed meanwhile, the dialog below says so, unless what it is now can't be read.
        error={<SaveError error={isChangedSince(save.error) ? current.error : save.error} />}
        onSubmit={submit}
      >
        <DocumentFields
          state={state}
          files={files}
          dropDisabled={guard.asking || conflict !== undefined || save.isPending}
        />
        {files.removedCount > 0 ? (
          <Alert
            tone="info"
            action={
              <Button variant="secondary" onClick={renewInstead}>
                {t("form.renewInstead")}
              </Button>
            }
          >
            {t("form.renewHint")}
          </Alert>
        ) : null}
        <OfflineNote online={online} />
      </FormDialog>
      {conflict === undefined || guard.asking ? null : (
        <ConflictDialog
          saved={conflict}
          ownNote={state.draft.note.trim()}
          saving={save.isPending}
          onBack={() => {
            setConflict(undefined);
          }}
          onOpenSaved={() => {
            guard.release();
            onClose();
          }}
          onSaveOwn={submit}
        />
      )}
      <UnsavedDialog guard={guard} />
    </>
  );
}

/** What a document holds, in the order the design shows it. */
function DocumentFields({
  state,
  files,
  titleInput,
  dropDisabled,
}: {
  readonly state: DraftState;
  readonly files: DocumentFiles;
  readonly titleInput?: RefObject<HTMLInputElement | null>;
  readonly dropDisabled: boolean;
}) {
  const { t } = useTranslation("documents");
  const today = useMemberToday();
  const { draft, setDraft, checked } = state;
  const change = (fields: Partial<DocumentDraft>) => {
    setDraft((current) => ({ ...current, ...fields }));
  };

  return (
    <>
      <Input
        {...(titleInput === undefined ? {} : { ref: titleInput })}
        label={t("form.title")}
        placeholder={t("form.titlePlaceholder")}
        autoComplete="off"
        maxLength={DOCUMENT_TITLE_MAX_LENGTH}
        error={checked && draft.title.trim() === "" ? t("form.needsTitle") : undefined}
        value={draft.title}
        onChange={(event) => {
          change({ title: event.target.value });
        }}
      />
      <FilesField
        label={t("files.label")}
        files={files}
        checked={checked}
        disabled={dropDisabled}
      />
      <Field label={t("form.category")} width="lg">
        <Select
          value={draft.category}
          options={documentCategories.map((category) => ({
            value: category,
            label: t(`categories.${category}`),
          }))}
          onChange={(value) => {
            const category = documentCategories.find((candidate) => candidate === value);
            if (category !== undefined) change({ category });
          }}
        />
      </Field>
      <DateField
        label={t("form.expires")}
        optional={t("form.optional")}
        error={checked && state.dateIncomplete ? t("form.badDate") : undefined}
        value={draft.expiresOn}
        today={today}
        onChange={(expiresOn) => {
          change({ expiresOn });
        }}
        onIncomplete={state.setDateIncomplete}
      />
      <Field label={t("form.note")} optional={t("form.optional")}>
        <Textarea
          rows={3}
          placeholder={t("form.notePlaceholder")}
          maxLength={DOCUMENT_NOTE_MAX_LENGTH}
          value={draft.note}
          onChange={(event) => {
            change({ note: event.target.value });
          }}
        />
      </Field>
    </>
  );
}

/** Why the form wasn't saved; a file the server can't read is named on its own row instead. */
export function SaveError({ error }: { readonly error: unknown }) {
  const { t } = useTranslation("documents");
  if (error === null || unsupportedFileId(error) !== undefined) return null;
  return <Alert tone="danger">{saveErrorText(error, t)}</Alert>;
}

/** Says why a form can't be sent while the device has no connection. */
export function OfflineNote({ online }: { readonly online: boolean }) {
  const { t } = useTranslation("documents");
  return online ? null : <Alert tone="warning">{t("form.offline")}</Alert>;
}
