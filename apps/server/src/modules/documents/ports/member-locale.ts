import type { DocumentCategory } from "../domain/document.ts";

/** How the list and the search read for one member: their language, and the day it is for them. */
export interface MemberLocale {
  /** The member's language, as a BCP 47 tag. */
  language(memberId: string): string;
  /** The day it is in the member's own time zone, else the family's, as `YYYY-MM-DD`. */
  today(memberId: string): string;
  /** Each category's name in the member's language, as the apps show it. */
  categoryNames(memberId: string): Readonly<Record<DocumentCategory, string>>;
}
