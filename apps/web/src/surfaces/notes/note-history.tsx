import type { NoteVersionEntry } from "@nothomealone/contracts";
import { Alert, Button, Drawer, Icon } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNoteVersions } from "../../api/notes.ts";
import { SIDE_BAR_QUERY, useMediaQuery } from "../../shell/use-media-query.ts";
import { NoteVersionView, VersionLabel, VersionSaved } from "./note-version-view.tsx";

/**
 * The note's History button and the panel it opens: the note's versions, newest first, each with
 * who saved it and when, which open one by one to read and, for a member who may edit, to restore.
 * The history loads while the panel is open and refetches as the note or its checklist changes
 * (notes-surface.tsx); the panel goes with the page when the note is deleted or hidden.
 */
export function NoteHistory({
  noteId,
  canRestore,
  onRestored,
}: {
  readonly noteId: string;
  readonly canRestore: boolean;
  /** Called once a restore is done, the note in the cache as it made it, and the panel closed. */
  readonly onRestored: () => void;
}) {
  const { t } = useTranslation("notes");
  const wide = useMediaQuery(SIDE_BAR_QUERY);
  const [open, setOpen] = useState(false);
  // The version being read; the list while undefined.
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const versions = useNoteVersions(noteId, open);
  const currentId = versions.data?.versions[0]?.id;

  function close() {
    setOpen(false);
    setChosen(undefined);
  }

  return (
    <>
      <Button
        variant="secondary"
        iconLeft={<Icon name="history" size={14} />}
        onClick={() => {
          setOpen(true);
        }}
      >
        {t("history.open")}
      </Button>
      <Drawer
        open={open}
        title={t("history.title")}
        closeLabel={t("history.close")}
        onClose={close}
        placement={wide ? "right" : "bottom"}
      >
        {chosen === undefined ? (
          <VersionList versions={versions} onChoose={setChosen} />
        ) : (
          <NoteVersionView
            noteId={noteId}
            versionId={chosen}
            current={chosen === currentId}
            canRestore={canRestore}
            onBack={() => {
              setChosen(undefined);
            }}
            onRestored={() => {
              close();
              onRestored();
            }}
          />
        )}
      </Drawer>
    </>
  );
}

/** The versions, newest first, the newest marked Current; each opens to read. */
function VersionList({
  versions,
  onChoose,
}: {
  readonly versions: ReturnType<typeof useNoteVersions>;
  readonly onChoose: (versionId: string) => void;
}) {
  const { t } = useTranslation("notes");
  if (versions.isError) return <Alert tone="danger">{t("history.loadFailed")}</Alert>;
  if (!versions.isSuccess) return null;
  if (versions.data.versions.length === 0) {
    return <p className="m-0 type-body text-subtle-foreground">{t("history.empty")}</p>;
  }
  return (
    <ul aria-label={t("history.versions")} className="m-0 flex list-none flex-col gap-0.5 p-0">
      {versions.data.versions.map((version, index) => (
        <li key={version.id}>
          <VersionEntry
            version={version}
            current={index === 0}
            onChoose={() => {
              onChoose(version.id);
            }}
          />
        </li>
      ))}
    </ul>
  );
}

/** One version in the list: its number, its title, and who saved it when. */
function VersionEntry({
  version,
  current,
  onChoose,
}: {
  readonly version: NoteVersionEntry;
  readonly current: boolean;
  readonly onChoose: () => void;
}) {
  const { t } = useTranslation("notes");
  return (
    <button
      type="button"
      onClick={onChoose}
      className="flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-md border-0 bg-transparent px-2.5 py-2 text-left text-foreground transition-colors duration-fast ease-out hover:bg-accent focus-visible:shadow-focus"
    >
      <VersionLabel version={version} current={current} />
      <span className="type-body wrap-anywhere">
        {version.title === "" ? t("untitled") : version.title}
      </span>
      <VersionSaved version={version} />
    </button>
  );
}
