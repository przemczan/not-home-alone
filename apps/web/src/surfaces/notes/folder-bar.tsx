import { NO_FOLDER, type NoteFolder } from "@nothomealone/contracts";
import { Alert, Button, Dialog, Icon, IconButton, Menu, cn } from "@nothomealone/design-system";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useDeleteFolder, useNoteFolders } from "../../api/notes.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { memberColourSwatches } from "../../shell/profile/colour-field.tsx";
import { FolderDialog } from "./folder-dialog.tsx";
import { notesPath, notesViewHref, type NotesSearch } from "./paths.ts";

/**
 * The places of the member's notebook, each a link: All notes, No folder, each of their own folders
 * with its colour and its menu, and Archive; then a button to make a folder.
 */
export function FolderBar({ search }: { readonly search: NotesSearch }) {
  const { t } = useTranslation("notes");
  const folders = useNoteFolders();
  const navigate = useNavigate();
  const [making, setMaking] = useState(false);
  const archived = search.archived === true;

  return (
    <nav aria-label={t("folders.label")} className="flex flex-col gap-2">
      <ul className="m-0 flex list-none flex-wrap items-center gap-2 p-0">
        <Place search={{}} current={!archived && search.folder === undefined}>
          <Icon name="notebook-pen" size={14} />
          {t("folders.all")}
        </Place>
        <Place search={{ folder: NO_FOLDER }} current={!archived && search.folder === NO_FOLDER}>
          <Icon name="inbox" size={14} />
          {t("filing.noFolder")}
        </Place>
        {(folders.data?.folders ?? []).map((folder) => (
          <Place
            key={folder.id}
            search={{ folder: folder.id }}
            current={!archived && search.folder === folder.id}
            menu={
              <FolderMenu
                folder={folder}
                onDeleted={() => {
                  if (search.folder === folder.id) void navigate({ href: notesViewHref({}) });
                }}
              />
            }
          >
            <span
              aria-hidden="true"
              className={cn("size-3 flex-none rounded-full", memberColourSwatches[folder.colour])}
            />
            <span className="wrap-anywhere">{folder.name}</span>
          </Place>
        ))}
        <Place search={{ archived: true }} current={archived}>
          <Icon name="archive" size={14} />
          {t("filing.archiveView")}
        </Place>
        <li>
          <Button
            variant="ghost"
            iconLeft={<Icon name="folder-plus" size={14} />}
            onClick={() => {
              setMaking(true);
            }}
          >
            {t("folders.new")}
          </Button>
        </li>
      </ul>
      {folders.isError ? <Alert tone="danger">{t("folders.loadFailed")}</Alert> : null}
      {making ? (
        <FolderDialog
          onClose={() => {
            setMaking(false);
          }}
          onSaved={(folder) => {
            void navigate({ href: notesViewHref({ folder: folder.id }) });
          }}
        />
      ) : null}
    </nav>
  );
}

/** One place of the bar: a link to its notes, marked when it is the one shown, and its menu. */
function Place({
  search,
  current,
  menu,
  children,
}: {
  readonly search: NotesSearch;
  readonly current: boolean;
  readonly menu?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <li
      className={cn(
        "flex items-center rounded-control border border-solid",
        current ? "border-accent bg-accent-subtle" : "border-border bg-surface",
      )}
    >
      <Link
        // The href, which carries the search, wins over `to`, which the types ask for.
        to={notesPath}
        href={notesViewHref(search)}
        aria-current={current ? "page" : undefined}
        className="flex min-h-control-md items-center gap-2 rounded-control px-3 type-body-sm text-fg-1 no-underline hover:bg-control-hover focus-visible:shadow-focus"
      >
        {children}
      </Link>
      {menu}
    </li>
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
            icon={<Icon name="more-horizontal" size={14} />}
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
