import type { NoteSummary } from "@nothomealone/contracts";
import { Alert, Card, EmptyState, Icon, PageHeader } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { useMembers } from "../../api/members.ts";
import { useNotes } from "../../api/notes.ts";
import { useSession } from "../../api/session.ts";
import { memberName } from "../../shell/member-name.ts";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { newNotePath, notePath } from "./paths.ts";
import { plainPreview } from "./plain-preview.ts";
import { useCanEdit } from "./use-can-edit.ts";

/** The member's own notes and the family's shared ones, each leading to its screen. */
export function NotesPage() {
  const { t } = useTranslation("notes");
  const headingId = useId();
  const notes = useNotes();
  const canEdit = useCanEdit();

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        title={<span id={headingId}>{t("list.title")}</span>}
        actions={
          canEdit ? (
            <RouterButtonLink to={newNotePath} iconLeft={<Icon name="plus" size={14} />}>
              {t("list.newNote")}
            </RouterButtonLink>
          ) : null
        }
      />
      {notes.isError ? <Alert tone="danger">{t("list.loadFailed")}</Alert> : null}
      {notes.isSuccess && notes.data.notes.length === 0 ? (
        <Card padding="none">
          <EmptyState
            icon="notebook-pen"
            title={t(canEdit ? "list.empty" : "list.emptyViewOnly")}
            compact
          />
        </Card>
      ) : null}
      {notes.isSuccess && notes.data.notes.length > 0 ? (
        <ul aria-labelledby={headingId} className="m-0 flex list-none flex-col gap-3 p-0">
          {notes.data.notes.map((note) => (
            <li key={note.id}>
              <NoteCard note={note} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** A note as a card that is all one link: its title, whether it is shared, its preview and owner. */
function NoteCard({ note }: { readonly note: NoteSummary }) {
  const { t } = useTranslation("notes");
  const session = useSession();
  const members = useMembers();
  const viewerId = session.data?.signedIn === true ? session.data.member.id : undefined;
  const owner = members.data?.members.find((member) => member.id === note.ownerId);
  const sharing = note.shared ? t("list.shared") : t("list.private");

  return (
    <Link
      to={notePath(note.id)}
      className="flex min-h-row flex-col gap-1 rounded-card border border-solid border-border bg-surface px-4 py-3 text-fg-1 no-underline hover:bg-control-hover focus-visible:shadow-focus"
    >
      <span className="flex items-center gap-2">
        <span className="min-w-0 flex-1 type-body font-semibold wrap-anywhere">
          {note.title === "" ? t("untitled") : note.title}
        </span>{" "}
        <span title={sharing} className="flex-none text-fg-3">
          <Icon name={note.shared ? "users" : "lock"} size={16} />
          <span className="sr-only">{sharing}</span>
        </span>
      </span>
      {note.preview === "" ? null : (
        <span className="line-clamp-3 type-body-sm text-fg-2 wrap-anywhere">
          {plainPreview(note.preview)}
        </span>
      )}
      {/* Named once the members load: a name not found before then isn't one who left. */}
      {note.ownerId === viewerId || !members.isSuccess ? null : (
        <span className="type-body-sm text-fg-3">
          {t("list.by", {
            name: owner === undefined ? t("note.unknownMember") : memberName(owner, t),
          })}
        </span>
      )}
    </Link>
  );
}
