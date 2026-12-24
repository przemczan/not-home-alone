import type { DocumentCategory } from "../domain/document.ts";

/** How the list and the search read for one member: their language. */
export interface MemberLocale {
  /** The member's language, as a BCP 47 tag. */
  language(memberId: string): string;
  /** Each category's name in the member's language, as the apps show it. */
  categoryNames(memberId: string): Readonly<Record<DocumentCategory, string>>;
}
