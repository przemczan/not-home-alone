import { noteSavedEvent } from "@nothomealone/contracts";
import { Alert } from "@nothomealone/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { noteQueryKey } from "../../api/notes.ts";
import { useLiveEvent } from "../../shell/live-updates-provider.tsx";
import { useMemberName } from "./use-member-name.ts";

/** Another member's save of the open note: who saved it, and the version it made. */
interface OthersSave {
  readonly savedBy: string;
  readonly version: number;
}

/**
 * Hears saves of the open note newer than the version the member's edit started from. With no
 * changes not saved, the note reloads quietly; with some, it stays as it is, so a draft is never
 * overwritten. A save by another member shows a banner naming them, which with changes not saved
 * warns that saving will ask what to keep. It goes once the note is saved again.
 */
export function SavedByBanner({
  noteId,
  viewerId,
  version,
  baseVersion,
  dirty,
}: {
  readonly noteId: string;
  readonly viewerId: string;
  /** The note's version as the screen has it. */
  readonly version: number;
  /** The version the member's edit started from: the note's own while nothing is changed. */
  readonly baseVersion: number;
  /** Whether the member has changes not saved. */
  readonly dirty: boolean;
}) {
  const { t } = useTranslation("notes");
  const queryClient = useQueryClient();
  const nameOf = useMemberName();
  const [othersSave, setOthersSave] = useState<OthersSave | undefined>(undefined);

  useLiveEvent(noteSavedEvent.type, (event) => {
    const parsed = noteSavedEvent.schema.safeParse(event);
    if (!parsed.success || parsed.data.noteId !== noteId || parsed.data.version <= baseVersion) {
      return;
    }
    if (!dirty) void queryClient.invalidateQueries({ queryKey: noteQueryKey(noteId) });
    if (parsed.data.savedBy !== viewerId) {
      setOthersSave({ savedBy: parsed.data.savedBy, version: parsed.data.version });
    }
  });

  if (othersSave === undefined || othersSave.version < version || nameOf === undefined) {
    return null;
  }
  const unsaved = dirty && othersSave.version > baseVersion;
  return (
    <Alert
      tone={unsaved ? "warning" : "info"}
      onClose={() => {
        setOthersSave(undefined);
      }}
      closeLabel={t("banner.dismiss")}
    >
      {t(unsaved ? "banner.savedByUnsaved" : "banner.savedBy", {
        name: nameOf(othersSave.savedBy),
      })}
    </Alert>
  );
}
