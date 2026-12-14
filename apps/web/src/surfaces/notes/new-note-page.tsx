import { NOTE_TITLE_MAX_LENGTH } from "@nothomealone/contracts";
import { Alert, Button, Input, MarkdownEditor, PageHeader } from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useCreateNote } from "../../api/notes.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { useMarkdownEditorLabels } from "../../shell/markdown-editor-labels.ts";
import { BackLink } from "./back-link.tsx";
import { notePath } from "./paths.ts";
import { useCanEdit } from "./use-can-edit.ts";

/** A new note's title and text; saving makes it, private, and opens it. */
export function NewNotePage() {
  const { t } = useTranslation("notes");
  const canEdit = useCanEdit();
  const createNote = useCreateNote();
  const navigate = useNavigate();
  const editorLabels = useMarkdownEditorLabels();
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [needsContent, setNeedsContent] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = { title: title.trim(), text };
    if (content.title === "" && text.trim() === "") {
      setNeedsContent(true);
      return;
    }
    setNeedsContent(false);
    createNote.mutate(content, {
      onSuccess: (note) => {
        void navigate({ to: notePath(note.id) });
      },
    });
  }

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader eyebrow={<BackLink />} title={t("newNote.title")} />
      {canEdit ? (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <Input
            label={t("newNote.noteTitle")}
            autoComplete="off"
            maxLength={NOTE_TITLE_MAX_LENGTH}
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
            }}
          />
          <MarkdownEditor
            label={t("newNote.text")}
            value={text}
            onChange={setText}
            labels={editorLabels}
          />
          {needsContent ? <Alert tone="danger">{t("newNote.needsContent")}</Alert> : null}
          {createNote.isError ? (
            <Alert tone="danger">{t(commonErrorKey(createNote.error), { ns: "common" })}</Alert>
          ) : null}
          <div>
            <Button type="submit" loading={createNote.isPending}>
              {t("newNote.create")}
            </Button>
          </div>
        </form>
      ) : (
        <Alert tone="danger">{t("errors.modulePermissionTooLow", { ns: "common" })}</Alert>
      )}
    </div>
  );
}
