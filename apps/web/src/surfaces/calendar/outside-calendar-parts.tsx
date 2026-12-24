import type { OutsideCalendarColour } from "@nothomealone/contracts";
import { cn, Icon, memberColourTones, type CalendarViewEvent } from "@nothomealone/design-system";
import type { ReactNode } from "react";

/** A calendar's colour; null while its calendar isn't known, which draws in a neutral one. */
type Colour = OutsideCalendarColour | CalendarViewEvent["colour"];

function strongTone(colour: Colour): string | undefined {
  return colour === null ? undefined : memberColourTones(colour).strong;
}

const outlineClasses =
  "flex-none border-solid border-(--nha-member-strong,var(--nha-muted-foreground))";

/** The hollow square that stands for an outside calendar where a member has a dot. */
export function OutsideCalendarSquare({ colour }: { readonly colour: Colour }) {
  return (
    <span
      aria-hidden="true"
      className={cn(outlineClasses, "size-2.5 border-2")}
      style={{ "--nha-member-strong": strongTone(colour) }}
    />
  );
}

/** The feed icon in a square outlined in the calendar's colour. */
export function OutsideCalendarMark({ colour }: { readonly colour: Colour }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        outlineClasses,
        "grid size-9 place-items-center rounded-sm border-2 bg-card",
        "text-(--nha-member-strong,var(--nha-muted-foreground))",
      )}
      style={{ "--nha-member-strong": strongTone(colour) }}
    >
      <Icon name="rss" size={16} />
    </span>
  );
}

/** Which outside calendar something is of: its mark and name in a box, over a line about it. */
export function OutsideCalendarCard({
  name,
  colour,
  children,
}: {
  readonly name: string;
  readonly colour: Colour;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-md border border-solid border-border p-3">
      <OutsideCalendarMark colour={colour} />
      <div className="flex min-w-0 flex-col">
        <span className="type-body font-medium wrap-anywhere text-foreground">{name}</span>
        <span className="type-body-sm text-muted-foreground">{children}</span>
      </div>
    </div>
  );
}
