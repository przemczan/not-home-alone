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
  className?: string;
}

/**
 * A row of small overlapping `Avatar`s, at most `max`, then "+N" for the rest; read as one image
 * named by `label`. For who has seen a chat message.
 *
 * @example
 * <AvatarStack label="Seen by Ola, Jan" members={[{ id: "1", name: "Ola", color: "teal" }, { id: "2", name: "Jan" }]} />
 */
export function AvatarStack({ members, label, max = 4, className }: AvatarStackProps) {
  if (members.length === 0) return null;
  const shown = members.slice(0, Math.max(max, 0));
  const more = members.length - shown.length;
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn("inline-flex flex-none items-center", className)}
    >
      {shown.map((member, index) => (
        // Each overlaps the one before it, a surface-coloured ring keeping them apart.
        <span
          key={member.id}
          aria-hidden="true"
          className={cn("inline-flex rounded-full ring-2 ring-card", index > 0 && "-ml-1.5")}
        >
          <Avatar
            name={member.name}
            size="sm"
            {...(member.src === undefined ? {} : { src: member.src })}
            {...(member.color === undefined ? {} : { color: member.color })}
          />
        </span>
      ))}
      {more > 0 ? (
        <span
          aria-hidden="true"
          className="-ml-1.5 inline-grid h-6 min-w-6 place-items-center rounded-full bg-neutral-subtle px-1 type-caption font-semibold text-neutral-foreground ring-2 ring-card"
        >
          {`+${String(more)}`}
        </span>
      ) : null}
    </span>
  );
}
