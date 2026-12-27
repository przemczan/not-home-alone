import { shownMemberColour, type MemberColour, type NoteSummary } from "@nothomealone/contracts";
import { Avatar, Icon, ProgressBar, cn } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useMembers } from "../../api/members.ts";
import { useSession } from "../../api/session.ts";
import { MadeThroughMark } from "../../shell/made-through.tsx";
import { memberName } from "../../shell/member-name.ts";
import { noteTints } from "./colour-field.tsx";
import { NoteActionsMenu } from "./note-actions-menu.tsx";
import { notePath } from "./paths.ts";
import { plainPreview } from "./plain-preview.ts";

/**
 * A coloured card's border: its colour, darker on hover, spelled out so Tailwind finds every
 * class.
 */
const tintBorders = {
  red: "border-member-red/25 hover:border-member-red/50",
  orange: "border-member-orange/25 hover:border-member-orange/50",
  yellow: "border-member-yellow/25 hover:border-member-yellow/50",
  green: "border-member-green/25 hover:border-member-green/50",
  teal: "border-member-teal/25 hover:border-member-teal/50",
  blue: "border-member-blue/25 hover:border-member-blue/50",
  violet: "border-member-violet/25 hover:border-member-violet/50",
  pink: "border-member-pink/25 hover:border-member-pink/50",
} as const satisfies Record<MemberColour, string>;

/**
 * A note as a card, tinted with its colour. The whole card is the link to the note: its title,
 * preview, how much of its checklist is done, and its owner when someone else's (otherwise
 * whether it is private or shared), and when it was last saved. Beside the link, its ⋯ menu of
 * the member's actions, shown on hover or focus, and always on a touch screen.
 */
export function NoteCard({
  note,
  canEdit,
}: {
  readonly note: NoteSummary;
  readonly canEdit: boolean;
}) {
  const { t } = useTranslation("notes");
  const when = useFormatWhen();

  return (
    <article
      className={cn(
        "group relative flex min-w-0 flex-1 flex-col rounded-lg border border-solid shadow-xs transition duration-fast ease-out hover:shadow-md",
        note.colour === null
          ? "border-border bg-card hover:border-border-strong"
          : [noteTints[note.colour], tintBorders[note.colour]],
      )}
    >
      <Link
        to={notePath(note.id)}
        className="flex flex-1 flex-col gap-2 rounded-inherit px-4 pt-3.5 pb-3 text-foreground no-underline md:min-h-35"
      >
        <h3 className="m-0 line-clamp-2 pr-8 type-card-title wrap-anywhere">
          {note.title === "" ? t("untitled") : note.title}
        </h3>
        {note.preview === "" ? null : (
          <p className="m-0 line-clamp-3 type-body-sm text-muted-foreground wrap-anywhere">
            {plainPreview(note.preview)}
          </p>
        )}
        {note.checklistCount === 0 ? null : (
          <div className="flex items-center gap-2 type-body-sm text-muted-foreground tabular-nums">
            <Icon name="list-checks" size={16} />
            {t("checklist.done", { ticked: note.checklistTickedCount, count: note.checklistCount })}
            {/* The words say how far along it is; the bar only shows it. */}
            <div aria-hidden="true" className="max-w-24 flex-1">
              <ProgressBar
                size="sm"
                tone="success"
                value={note.checklistTickedCount}
                max={note.checklistCount}
              />
            </div>
          </div>
        )}
        <p
          className={cn(
            "m-0 mt-auto flex items-center gap-1.5 pt-1 type-caption",
            note.colour === null ? "text-subtle-foreground" : "text-muted-foreground",
          )}
        >
          <Owner note={note} />
          <MadeThroughMark item={note} />
          <time dateTime={note.updatedAt} className="ml-auto flex-none tabular-nums">
            {when(note.updatedAt)}
          </time>
        </p>
      </Link>
      <NoteActionsMenu
        note={note}
        canRecolour={canEdit}
        // Hidden until the card is hovered or holds the focus, where a pointer can hover; always
        // shown on a touch screen, and while its menu is open.
        className="absolute top-0.5 right-0.5 transition-opacity duration-fast ease-out has-[[aria-expanded=true]]:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0"
      />
    </article>
  );
}

/** Someone else's note names its owner; the member's own says whether it is private or shared. */
function Owner({ note }: { readonly note: NoteSummary }) {
  const { t } = useTranslation("notes");
  const session = useSession();
  const members = useMembers();
  const viewerId = session.data?.signedIn === true ? session.data.member.id : undefined;

  if (note.ownerId === viewerId) {
    return (
      <span className="flex min-w-0 items-center gap-1.5">
        <Icon name={note.shared ? "users" : "lock"} size={16} />
        {t(note.shared ? "list.shared" : "list.private")}
      </span>
    );
  }
  // Named once the members load: a name not found before then isn't one who left.
  if (!members.isSuccess) return null;
  const owner = members.data.members.find((member) => member.id === note.ownerId);
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      {owner === undefined ? null : (
        // The name beside it says who it is; the avatar is decoration here.
        <span aria-hidden="true" className="grid flex-none">
          <Avatar
            name={owner.displayName}
            color={shownMemberColour(owner)}
            size="xs"
            {...(owner.avatarUrl === null ? {} : { src: owner.avatarUrl })}
          />
        </span>
      )}
      <span className="min-w-0 truncate">
        {owner === undefined ? t("note.unknownMember") : memberName(owner, t)}
      </span>
    </span>
  );
}

/** When a note was last saved: the time today, "Yesterday", then the date, in the page's language. */
function useFormatWhen(): (iso: string) => string {
  const { t, i18n } = useTranslation("notes");
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "short" });
  const day = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "short" });
  const dayOfYear = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" });
  return (iso) => {
    const at = new Date(iso);
    const today = new Date();
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    if (at.toDateString() === today.toDateString()) return time.format(at);
    if (at.toDateString() === yesterday.toDateString()) return t("list.edited.yesterday");
    return (at.getFullYear() === today.getFullYear() ? day : dayOfYear).format(at);
  };
}
