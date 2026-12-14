import type { NoteSummary } from "@nothomealone/contracts";
import { Icon, cn } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useMembers } from "../../api/members.ts";
import { useSession } from "../../api/session.ts";
import { memberName } from "../../shell/member-name.ts";
import { noteTints } from "./colour-field.tsx";
import { NoteActionsMenu } from "./note-actions-menu.tsx";
import { notePath } from "./paths.ts";
import { plainPreview } from "./plain-preview.ts";

/**
 * A note as a card, tinted with its colour: a link to the note with its title, whether it is
 * pinned and shared, its preview, how much of its checklist is done and its owner; and beside it
 * the member's actions on it.
 */
export function NoteCard({
  note,
  canEdit,
}: {
  readonly note: NoteSummary;
  readonly canEdit: boolean;
}) {
  const { t } = useTranslation("notes");
  const session = useSession();
  const members = useMembers();
  const viewerId = session.data?.signedIn === true ? session.data.member.id : undefined;
  const owner = members.data?.members.find((member) => member.id === note.ownerId);
  const sharing = note.shared ? t("list.shared") : t("list.private");

  return (
    // The whole card shows the link's hover, so the menu's column shades with it; a coloured card
    // keeps its tint and shows it by its border.
    <div
      className={cn(
        "flex items-start gap-1 rounded-lg border border-solid border-border pr-2 has-[>a:hover]:border-border-strong",
        note.colour === null ? "bg-card has-[>a:hover]:bg-accent" : noteTints[note.colour],
      )}
    >
      <Link
        to={notePath(note.id)}
        className="flex min-h-row min-w-0 flex-1 flex-col gap-1 rounded-lg px-4 py-3 text-foreground no-underline focus-visible:shadow-focus"
      >
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1 type-body font-semibold wrap-anywhere">
            {note.title === "" ? t("untitled") : note.title}
          </span>{" "}
          {note.pinned ? <Mark icon="pin" label={t("filing.pinnedMark")} /> : null}
          <Mark icon={note.shared ? "users" : "lock"} label={sharing} />
        </span>
        {note.preview === "" ? null : (
          <span className="line-clamp-3 type-body-sm text-muted-foreground wrap-anywhere">
            {plainPreview(note.preview)}
          </span>
        )}
        {note.checklistCount === 0 ? null : (
          <span className="flex items-center gap-1.5 type-body-sm text-muted-foreground">
            <Icon name="list-checks" size={14} />
            {t("checklist.done", {
              ticked: note.checklistTickedCount,
              count: note.checklistCount,
            })}
          </span>
        )}
        {/* Named once the members load: a name not found before then isn't one who left. */}
        {note.ownerId === viewerId || !members.isSuccess ? null : (
          <span className="type-body-sm text-subtle-foreground">
            {t("list.by", {
              name: owner === undefined ? t("note.unknownMember") : memberName(owner, t),
            })}
          </span>
        )}
      </Link>
      <div className="flex-none pt-2">
        <NoteActionsMenu note={note} canRecolour={canEdit} />
      </div>
    </div>
  );
}

/** A mark on the card, its icon named for a screen reader. */
function Mark({
  icon,
  label,
}: {
  readonly icon: "pin" | "users" | "lock";
  readonly label: string;
}) {
  return (
    <span title={label} className="flex-none text-subtle-foreground">
      <Icon name={icon} size={16} />
      <span className="sr-only">{label}</span>
    </span>
  );
}
