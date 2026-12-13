import type { Member } from "@nothomealone/contracts";
import type { TFunction } from "i18next";

/**
 * The name a member shows under: their display name, marked removed once they left or were
 * removed, as the shared items and history they leave behind show them. Any namespace's `t` will
 * do: the mark is in the common one.
 */
export function memberName(
  member: Pick<Member, "displayName" | "state">,
  t: TFunction<string>,
): string {
  return member.state === "removed"
    ? t("removedMember", { ns: "common", name: member.displayName })
    : member.displayName;
}
