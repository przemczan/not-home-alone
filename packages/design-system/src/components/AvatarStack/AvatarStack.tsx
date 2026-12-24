import { cn } from "../../lib/cn.ts";
import type { MemberColour } from "../../lib/memberColour.ts";
import { Avatar } from "../Avatar/Avatar.tsx";

/** One member of an `AvatarStack`. */
export interface AvatarStackMember {
  /** A stable key, such as the member's id. */
  id: string;
  /** Their name, for the initials and the colour from its hash. */
  name: string;
  /** Their photo; without it the avatar shows the initials. */
  src?: string;
  /** Their member colour. */
  color?: MemberColour;
}

export interface AvatarStackProps {
  /** The members, in the order they show; those past `max` are counted in "+N". */
  members: readonly AvatarStackMember[];
  /**
   * The stack's accessible name, which names every member, the ones in "+N" too, such as
   * "Seen by Ola, Jan". The avatars themselves are hidden from screen readers.
   */
  label: string;
  /**
   * How many avatars show at most; the rest become "+N".
   * @defaultValue 4
   */
  max?: number;
  /**
   * What it sits on, which the rings between the avatars match: a card, or `success-subtle` on one.
   * @defaultValue "card"
   */
  surface?: "card" | "success";
  className?: string;
}

/**
 * A row of small overlapping `Avatar`s, at most `max`, then "+N" for the rest; read as one image
 * named by `label`. For who has seen a chat message, or voted in a poll.
 *
 * @example
 * <AvatarStack label="Seen by Ola, Jan" members={[{ id: "1", name: "Ola", color: "teal" }, { id: "2", name: "Jan" }]} />
 */
export function AvatarStack({
  members,
  label,
  max = 4,
  surface = "card",
  className,
}: AvatarStackProps) {
  if (members.length === 0) return null;
  const shown = members.slice(0, Math.max(max, 0));
  const more = members.length - shown.length;
  const onSuccess = surface === "success";
  const ring = onSuccess ? "ring-2 ring-(--nha-success-on-card)" : "ring-2 ring-card";
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn("inline-flex flex-none items-center", className)}
    >
      {shown.map((member, index) => (
        // Each overlaps the one before it, by no more than leaves that one's initial in sight beside
        // the 3px its member colour's ring adds; a surface-coloured ring keeps them apart.
        <span
          key={member.id}
          aria-hidden="true"
          className={cn("inline-flex rounded-full", ring, index > 0 && "-ml-0.5")}
        >
          <Avatar
            name={member.name}
            size="sm"
            {...(member.src === undefined ? {} : { src: member.src })}
            {...(member.color === undefined ? {} : { color: member.color })}
            {...(onSuccess ? { className: "ring-offset-(color:--nha-success-on-card)" } : {})}
          />
        </span>
      ))}
      {more > 0 ? (
        <span
          aria-hidden="true"
          className={cn(
            "-ml-0.5 inline-grid h-6 min-w-6 place-items-center rounded-full bg-neutral-subtle px-1 type-caption font-semibold text-neutral-foreground",
            ring,
          )}
        >
          {`+${String(more)}`}
        </span>
      ) : null}
    </span>
  );
}
