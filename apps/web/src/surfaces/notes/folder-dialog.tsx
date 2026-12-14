import {
  FOLDER_NAME_MAX_LENGTH,
  type FolderColour,
  type NoteFolder,
} from "@nothomealone/contracts";
import { Alert, Button, Dialog, Input } from "@nothomealone/design-system";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useChangeFolder, useMakeFolder, type FolderDetails } from "../../api/notes.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { ColourField } from "../../shell/profile/colour-field.tsx";

/** A new folder's colour until the member picks another. */
const NEW_FOLDER_COLOUR: FolderColour = "blue";

/**
 * Makes a folder of the member's own, or renames and recolours one: its name and one of the eight
 * member colours. Rendered only while open, so each opening starts from the folder as it is.
 */
export function FolderDialog({
  folder,
  onClose,
  onSaved,
}: {
  /** The folder to change; a new one is made when left out. */
  readonly folder?: NoteFolder;
  readonly onClose: () => void;
  readonly onSaved?: (folder: NoteFolder) => void;
}) {
  const { t } = useTranslation("notes");
  const formId = useId();
  const [name, setName] = useState(folder?.name ?? "");
  const [colour, setColour] = useState<FolderColour>(folder?.colour ?? NEW_FOLDER_COLOUR);
  const [needsName, setNeedsName] = useState(false);
  const make = useMakeFolder();
  const change = useChangeFolder(folder?.id ?? "");
  const save = folder === undefined ? make : change;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const details: FolderDetails = { name: name.trim(), colour };
    if (details.name === "") {
      setNeedsName(true);
      return;
    }
    save.mutate(details, {
      onSuccess: (saved) => {
        onSaved?.(saved);
        onClose();
      },
    });
  }

  return (
    <Dialog
      open
      title={t(folder === undefined ? "folders.newTitle" : "folders.changeTitle")}
      closeLabel={t("folders.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("folders.cancel")}
          </Button>
          <Button type="submit" form={formId} loading={save.isPending}>
            {t(folder === undefined ? "folders.make" : "folders.save")}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input
          label={t("folders.name")}
          autoComplete="off"
          maxLength={FOLDER_NAME_MAX_LENGTH}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setNeedsName(false);
          }}
        />
        <ColourField value={colour} onChange={setColour} />
        {needsName ? <Alert tone="danger">{t("folders.needsName")}</Alert> : null}
        {save.isError ? (
          <Alert tone="danger">{t(commonErrorKey(save.error), { ns: "common" })}</Alert>
        ) : null}
      </form>
    </Dialog>
  );
}
