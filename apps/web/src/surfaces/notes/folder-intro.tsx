import type { NoteFolder } from "@nothomealone/contracts";
import { Alert, Button, Dialog, Icon, IconButton, Menu, cn } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useDeleteFolder } from "../../api/notes.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { memberColourSwatches } from "../../shell/profile/colour-field.tsx";
import { FolderDialog } from "./folder-dialog.tsx";

/**
 * What opens a chosen folder's content: its colour and name, how many notes it holds and that only
 * the member sees it, and its menu to rename, recolour or delete it.
 */
export function FolderIntro({
  folder,
  onDeleted,
}: {
  readonly folder: NoteFolder;
  /** Called once the folder is deleted, to leave the place that is gone. */
  readonly onDeleted: () => void;
}) {
  const { t } = useTranslation("notes");
  return (
    <div className="flex min-h-13 items-center gap-3">
      <span
        aria-hidden="true"
        className={cn("size-3.5 flex-none rounded-full", memberColourSwatches[folder.colour])}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h2 className="m-0 type-section-title text-foreground wrap-anywhere">{folder.name}</h2>
        <p className="m-0 type-body-sm text-subtle-foreground">
          {t("folders.count", { count: folder.noteCount })} · {t("folders.private")}
        </p>
      </div>
      <FolderMenu folder={folder} onDeleted={onDeleted} />
    </div>
  );
}

/** A folder's menu: renaming and recolouring it, and deleting it once confirmed. */
function FolderMenu({
  folder,
  onDeleted,
}: {
  readonly folder: NoteFolder;
  readonly onDeleted: () => void;
}) {
  const { t } = useTranslation("notes");
  const remove = useDeleteFolder(folder.id);
  const [open, setOpen] = useState<"change" | "delete" | undefined>(undefined);

  function close() {
    setOpen(undefined);
    remove.reset();
  }

  return (
    <>
      <Menu
        align="end"
        width={220}
        items={[
          {
            label: t("folders.change"),
            icon: <Icon name="pencil" size={14} />,
            onSelect: () => {
              setOpen("change");
            },
          },
          { divider: true },
          {
            label: t("folders.delete"),
            icon: <Icon name="trash-2" size={14} />,
            danger: true,
            onSelect: () => {
              setOpen("delete");
            },
          },
        ]}
        trigger={
          <IconButton
            label={t("folders.menu", { name: folder.name })}
            variant="ghost"
            icon={<Icon name="more-horizontal" size={16} />}
          />
        }
      />
      {open === "change" ? <FolderDialog folder={folder} onClose={close} /> : null}
      <Dialog
        open={open === "delete"}
        tone="danger"
        title={t("folders.deleteTitle", { name: folder.name })}
        description={t("folders.deleteBody")}
        closeLabel={t("folders.close")}
        onClose={close}
        actions={
          <>
            <Button variant="secondary" onClick={close}>
              {t("folders.cancel")}
            </Button>
            <Button
              variant="danger"
              loading={remove.isPending}
              onClick={() => {
                // Not mutate's onSuccess: the folders refetch before it would run, and this menu
                // goes with the folder, and an unmounted mutate calls nothing.
                void remove.mutateAsync().then(
                  () => {
                    close();
                    return onDeleted();
                  },
                  // The dialog shows the failure.
                  () => undefined,
                );
              }}
            >
              {t("folders.deleteConfirm")}
            </Button>
          </>
        }
      >
        {remove.isError ? (
          <Alert tone="danger">{t(commonErrorKey(remove.error), { ns: "common" })}</Alert>
        ) : null}
      </Dialog>
    </>
  );
}
