import {
  noteDeletedEvent,
  noteHiddenEvent,
  problemTypes,
  type Note,
  type SignedInMember,
} from "@nothomealone/contracts";
import { Alert, Icon, PageHeader, PageLayout } from "@nothomealone/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { checklistQueryKey, useNote } from "../../api/notes.ts";
import { useSession } from "../../api/session.ts";
import { problemTypeOf } from "../../shell/errors.ts";
import { useLiveEvent } from "../../shell/live-updates-provider.tsx";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { BackLink } from "./back-link.tsx";
import { notesPath } from "./paths.ts";

/** Why an open note left the member's screen while they had it open. */
type Gone = "noLongerShared" | "deleted";

/** A note's screen as it stands: the note, or why it isn't shown. */
export type OpenNote =
  | { readonly state: "open"; readonly note: Note; readonly viewer: SignedInMember }
  | { readonly state: "gone"; readonly why: Gone }
  | { readonly state: "failed"; readonly notFound: boolean }
  | { readonly state: "loading" };

/**
 * The note a screen shows, its note page or its history, which gives way to a message when the note
 * is made private or deleted while open, and drops its checklist then.
 */
export function useOpenNote(noteId: string): OpenNote {
  const details = useNote(noteId);
  const session = useSession();
  const queryClient = useQueryClient();
  const viewer = session.data?.signedIn === true ? session.data.member : undefined;
  const [gone, setGone] = useState<Gone | undefined>(undefined);
  const notFound = problemTypeOf(details.error) === problemTypes.notFound;

  function leave(why: Gone) {
    setGone(why);
    queryClient.removeQueries({ queryKey: checklistQueryKey(noteId) });
  }

  // Its owner still sees a note they made private, on another device say.
  useLiveEvent(noteHiddenEvent.type, (event) => {
    const parsed = noteHiddenEvent.schema.safeParse(event);
    const ownerId = details.data?.ownerId;
    if (parsed.success && parsed.data.noteId === noteId && ownerId !== viewer?.id) {
      leave("noLongerShared");
    }
  });
  useLiveEvent(noteDeletedEvent.type, (event) => {
    const parsed = noteDeletedEvent.schema.safeParse(event);
    if (parsed.success && parsed.data.noteId === noteId) leave("deleted");
  });
  useEffect(() => {
    if (notFound) queryClient.removeQueries({ queryKey: checklistQueryKey(noteId) });
  }, [notFound, queryClient, noteId]);

  if (gone !== undefined) return { state: "gone", why: gone };
  if (details.isError) return { state: "failed", notFound };
  if (!details.isSuccess || viewer === undefined) return { state: "loading" };
  return { state: "open", note: details.data, viewer };
}

/** What a note's screen shows in place of the note: why it went, why it failed, or nothing yet. */
export function NoteUnavailable({
  open,
}: {
  readonly open: Exclude<OpenNote, { readonly state: "open" }>;
}) {
  const { t } = useTranslation("notes");
  if (open.state === "gone") {
    return (
      <PageLayout>
        <PageHeader title={t(`note.${open.why}`)} />
        <div>
          <RouterButtonLink
            to={notesPath}
            variant="secondary"
            iconLeft={<Icon name="arrow-left" size={14} />}
          >
            {t("note.backToNotes")}
          </RouterButtonLink>
        </div>
      </PageLayout>
    );
  }
  return (
    <PageLayout>
      <BackLink />
      {open.state === "failed" ? (
        <Alert tone="danger">{t(open.notFound ? "note.notFound" : "note.loadFailed")}</Alert>
      ) : null}
    </PageLayout>
  );
}
