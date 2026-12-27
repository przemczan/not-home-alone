import type { ReminderLink } from "../domain/reminders.ts";

/** The member a link is resolved for. */
export interface LinkReader {
  readonly memberId: string;
  readonly role: "parent" | "child";
  readonly isAdmin: boolean;
}

/** Other modules' items that reminders link to. */
export interface LinkedItems {
  /** Whether the member may open the item now; a private note's link never opens. */
  isAvailableTo(reader: LinkReader, link: ReminderLink): boolean;
}
