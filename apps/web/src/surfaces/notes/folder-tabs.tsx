import { NO_FOLDER } from "@nothomealone/contracts";
import { Button, Icon, Tabs, cn } from "@nothomealone/design-system";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNoteFolders } from "../../api/notes.ts";
import { memberColourSwatches } from "../../shell/profile/colour-field.tsx";
import { FolderDialog } from "./folder-dialog.tsx";
import { notesPath, notesViewHref, type NotesSearch } from "./paths.ts";

/** The tab of All notes, No folder and Archive; a folder's tab is its id. */
const ALL = "all";
const ARCHIVE = "archive";

/** Which tab the search shows. */
function tabOf(search: NotesSearch): string {
  if (search.archived === true) return ARCHIVE;
  return search.folder ?? ALL;
}

/**
 * The places of the member's notebook as the notes screen's tabs, always in this order: All notes,
 * No folder, each of their own folders with its colour and count, and Archive; then a button to
 * make a folder, which opens it once made. Each tab is a link to its place (`?folder=`,
 * `?archived=1`); the tab bar scrolls sideways rather than wrap, the chosen tab in view.
 */
export function FolderTabs({ search }: { readonly search: NotesSearch }) {
  const { t } = useTranslation("notes");
  const folders = useNoteFolders();
  const navigate = useNavigate();
  const [making, setMaking] = useState(false);

  return (
    <div className="flex items-end">
      <Tabs
        aria-label={t("folders.label")}
        value={tabOf(search)}
        className="min-w-0 flex-1"
        tabs={[
          {
            value: ALL,
            href: notesViewHref({}),
            label: <Place icon="notebook-pen">{t("folders.all")}</Place>,
          },
          {
            value: NO_FOLDER,
            href: notesViewHref({ folder: NO_FOLDER }),
            label: <Place icon="inbox">{t("filing.noFolder")}</Place>,
          },
          ...(folders.data?.folders ?? []).map((folder) => ({
            value: folder.id,
            href: notesViewHref({ folder: folder.id }),
            count: folder.noteCount,
            label: (
              <>
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-2.5 flex-none rounded-full",
                    memberColourSwatches[folder.colour],
                  )}
                />
                {folder.name}
              </>
            ),
          })),
          {
            value: ARCHIVE,
            href: notesViewHref({ archived: true }),
            label: <Place icon="archive">{t("filing.archiveView")}</Place>,
          },
        ]}
        renderLink={({ href, children, ...rest }) => (
          // The href, which carries the search, wins over `to`, which the types ask for.
          <Link to={notesPath} href={href} {...rest}>
            {children}
          </Link>
        )}
      />
      {/* Beside the strip rather than in it, so it stays in reach however far the tabs scroll. */}
      <div className="flex-none border-b border-solid border-border pl-2">
        <Button
          variant="ghost"
          iconLeft={<Icon name="folder-plus" size={14} />}
          className="text-muted-foreground max-md:w-control-md max-md:gap-0 max-md:px-0"
          onClick={() => {
            setMaking(true);
          }}
        >
          <span className="max-md:sr-only">{t("folders.new")}</span>
        </Button>
      </div>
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
    </div>
  );
}

/** A place's label with its icon. */
function Place({
  icon,
  children,
}: {
  readonly icon: "notebook-pen" | "inbox" | "archive";
  readonly children: string;
}) {
  return (
    <>
      <Icon name={icon} size={16} />
      {children}
    </>
  );
}
