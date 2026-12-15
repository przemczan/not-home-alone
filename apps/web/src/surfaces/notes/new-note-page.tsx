import { NOTE_TITLE_MAX_LENGTH } from "@nothomealone/contracts";
import {
  Alert,
  Card,
  Field,
  Icon,
  Input,
  MarkdownEditor,
  PageHeader,
  PageLayout,
  type IconName,
} from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useCreateNote } from "../../api/notes.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { useMarkdownEditorLabels } from "../../shell/markdown-editor-labels.ts";
import { BackLink } from "./back-link.tsx";
import { DraftChecklist, draftItem, itemsToSave, type DraftItem } from "./draft-checklist.tsx";
import { FormFooter } from "./form-footer.tsx";
import { LeaveDialog, useLeaveGuard } from "./leave-guard.tsx";
import { notePath, notesPath, type NewNoteSearch } from "./paths.ts";
import { useCanEdit } from "./use-can-edit.ts";

/** Reads the new note screen's search: `checklist=1` for a checklist; anything else is left out. */
export function validateNewNoteSearch(search: Record<string, unknown>): NewNoteSearch {
  const checklist = search["checklist"];
  return checklist === 1 || checklist === "1" || checklist === true ? { checklist: true } : {};
}

/**
 * A new note or checklist, a draft in the page until saved: saving makes it, private, and opens
 * it. A checklist starts with its items and the text folded away; a note the other way round.
 */
export function NewNotePage({ checklist }: { readonly checklist: boolean }) {
  const { t } = useTranslation("notes");
  const canEdit = useCanEdit();
  const header = (
    <PageHeader
      back={<BackLink />}
      title={t(checklist ? "newNote.checklistTitle" : "newNote.title")}
    />
  );
  return canEdit ? (
    <NewNoteForm checklist={checklist} header={header} />
  ) : (
    <PageLayout width="narrow">
      {header}
      <Alert tone="danger">{t("errors.modulePermissionTooLow", { ns: "common" })}</Alert>
    </PageLayout>
  );
}

function NewNoteForm({
  checklist,
  header,
}: {
  readonly checklist: boolean;
  readonly header: ReactNode;
}) {
  const { t } = useTranslation("notes");
  const createNote = useCreateNote();
  const navigate = useNavigate();
  const editorLabels = useMarkdownEditorLabels();
  const formId = useId();
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [showText, setShowText] = useState(!checklist);
  // Undefined while the checklist is folded away.
  const [items, setItems] = useState<readonly DraftItem[] | undefined>(
    checklist ? [draftItem()] : undefined,
  );
  const [needsContent, setNeedsContent] = useState(false);
  const saving = createNote.isPending;
  const toSave = itemsToSave(items ?? []);
  const unsaved = title.trim() !== "" || text.trim() !== "" || toSave.length > 0;
  const guard = useLeaveGuard(unsaved);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const trimmed = title.trim();
    if (!unsaved) {
      setNeedsContent(true);
      return;
    }
    setNeedsContent(false);
    createNote.mutate(
      {
        title:
          trimmed === "" && checklist && toSave.length > 0 ? t("checklist.defaultTitle") : trimmed,
        text,
        ...(toSave.length > 0 ? { checklist: toSave } : {}),
      },
      {
        onSuccess: (note) => {
          // In place of the draft, so Back doesn't land on an empty one.
          void navigate({ to: notePath(note.id), replace: true, ignoreBlocker: true });
        },
      },
    );
  }

  const textEditor = showText ? (
    <MarkdownEditor
      label={t("newNote.text")}
      value={text}
      onChange={setText}
      labels={editorLabels}
      disabled={saving}
      // Opened by "Add text": the member means to type in it.
      autoFocus={checklist}
    />
  ) : (
    <AddPart
      icon="file-text"
      label={t("newNote.addText")}
      hint={t("newNote.addTextHint")}
      disabled={saving}
      onClick={() => {
        setShowText(true);
      }}
    />
  );
  const draftChecklist =
    items === undefined ? (
      <AddPart
        icon="list-checks"
        label={t("newNote.addChecklist")}
        hint={t("newNote.addChecklistHint")}
        disabled={saving}
        onClick={() => {
          setItems([draftItem()]);
        }}
      />
    ) : (
      <DraftChecklist items={items} onItemsChange={setItems} readOnly={saving} />
    );

  return (
    <>
      <PageLayout width="narrow">
        {header}
        <Card>
          <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
            <Field
              label={t("newNote.noteTitle")}
              optional={t("newNote.optional")}
              error={needsContent ? t("newNote.needsContent") : undefined}
              hint={checklist ? t("newNote.titleHint") : undefined}
            >
              <Input
                autoComplete="off"
                maxLength={NOTE_TITLE_MAX_LENGTH}
                placeholder={checklist ? t("checklist.defaultTitle") : undefined}
                // A checklist's first item takes the focus instead.
                autoFocus={!checklist}
                readOnly={saving}
                value={title}
                onChange={(event) => {
                  setTitle(event.target.value);
                }}
              />
            </Field>
            {textEditor}
            {draftChecklist}
            {createNote.isError ? (
              <Alert tone="danger">{t(commonErrorKey(createNote.error), { ns: "common" })}</Alert>
            ) : null}
          </form>
        </Card>
      </PageLayout>
      <FormFooter
        status={t("newNote.notSaved")}
        secondaryLabel={t("newNote.cancel")}
        onSecondary={() => {
          void navigate({ to: notesPath });
        }}
        primaryLabel={t(checklist ? "newNote.createChecklist" : "newNote.create")}
        form={formId}
        saving={saving}
        width="narrow"
        replacesBottomBar
      />
      <LeaveDialog guard={guard} subject={checklist ? "checklistDraft" : "noteDraft"} />
    </>
  );
}

/** A folded part of the note, opened by this button: the text, or the checklist. */
function AddPart({
  icon,
  label,
  hint,
  disabled,
  onClick,
}: {
  readonly icon: IconName;
  readonly label: string;
  readonly hint: string;
  readonly disabled: boolean;
  readonly onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex min-h-13 w-full cursor-pointer items-center gap-3 rounded-md border border-dashed border-border-strong bg-transparent px-3.5 text-left type-label text-muted-foreground hover:border-muted-foreground hover:bg-accent hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
    >
      <Icon name={icon} size={16} />
      {label}
      <span className="ml-auto hidden type-caption text-subtle-foreground md:inline">{hint}</span>
    </button>
  );
}
