import { NO_FOLDER } from "@nothomealone/contracts";
import { Alert, Button, Dialog, RadioGroup, cn } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useFileNote, useNoteFolders } from "../../api/notes.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { memberColourSwatches } from "../../shell/profile/colour-field.tsx";

/**
 * Files a note in one of the member's own folders, or in No folder, for them alone. Rendered only
 * while open, so each opening starts from where the note is filed now.
 */
export function MoveToFolderDialog({
  noteId,
  folderId,
  onClose,
}: {
  readonly noteId: string;
  /** The member's folder the note is filed in now; null for No folder. */
  readonly folderId: string | null;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("notes");
  const folders = useNoteFolders();
  const file = useFileNote(noteId);
  const [chosen, setChosen] = useState(folderId ?? NO_FOLDER);

  return (
    <Dialog
      open
      title={t("filing.moveTo")}
      closeLabel={t("folders.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("folders.cancel")}
          </Button>
          <Button
            loading={file.isPending}
            onClick={() => {
              file.mutate(chosen === NO_FOLDER ? null : chosen, { onSuccess: onClose });
            }}
          >
            {t("filing.move")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {folders.isError ? <Alert tone="danger">{t("folders.loadFailed")}</Alert> : null}
        <RadioGroup
          label={t("filing.folder")}
          value={chosen}
          onChange={setChosen}
          options={[
            { value: NO_FOLDER, label: t("filing.noFolder") },
            ...(folders.data?.folders ?? []).map((folder) => ({
              value: folder.id,
              label: (
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-3 flex-none rounded-full",
                      memberColourSwatches[folder.colour],
                    )}
                  />
                  <span className="wrap-anywhere">{folder.name}</span>
                </span>
              ),
            })),
          ]}
        />
        {file.isError ? (
          <Alert tone="danger">{t(commonErrorKey(file.error), { ns: "common" })}</Alert>
        ) : null}
      </div>
    </Dialog>
  );
}
