import type { Language } from "@nothomealone/translations";
import { InvalidMemberDetails, NotAllowed } from "../domain/errors.ts";
import { normalizeDisplayName, normalizeUsername, type Member } from "../domain/member.ts";
import {
  checkedBirthday,
  mayManageProfile,
  type Birthday,
  type CustomMemberColour,
  type MemberColour,
} from "../domain/profile.ts";
import type { AuditOrigin, AuditRecorder, ProfileField } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { FamilyProfile } from "../ports/family-profile.ts";
import type { MemberProfilesChanged } from "../ports/member-profiles-changed.ts";
import type { MemberRepository, ProfileUpdate } from "../ports/member-repository.ts";
import type { MembersChangedPublisher } from "../ports/members-changed-publisher.ts";
import type { MemberTimeZonesChanged } from "../ports/member-time-zones-changed.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { memberToManage, type Actor } from "./actor.ts";

/** In the order an audit entry names them; `colour` stands for the custom colour too. */
const profileFields: readonly ProfileField[] = [
  "displayName",
  "username",
  "language",
  "timeZone",
  "colour",
  "birthday",
];

/** The fields every member sees in the member list; a member's language and time zone are their own. */
const listedFields: readonly ProfileField[] = ["displayName", "username", "colour", "birthday"];

/** The profile fields to change; each one left out stays as it is. */
export interface ProfileChange {
  readonly displayName?: string | undefined;
  readonly username?: string | undefined;
  /** The member's own alone; null follows the instance's default language. */
  readonly language?: Language | null | undefined;
  /** The member's own alone; an IANA time zone, or null to follow the family's (0025). */
  readonly timeZone?: string | null | undefined;
  /** One of the eight; it clears the custom colour unless `customColour` is given too. */
  readonly colour?: MemberColour | undefined;
  /** Shown instead of `colour`; null goes back to `colour`. */
  readonly customColour?: CustomMemberColour | null | undefined;
  /** Null removes it. */
  readonly birthday?: Birthday | null | undefined;
}

/**
 * Changes a profile's display name, username, language, time zone, colour or birthday
 * (docs/accounts-and-access/decisions/0013-profile-and-avatar.md): the member's own, or one they
 * manage (0012), whose language and time zone stay theirs. One audit entry names the fields that
 * changed. A change of time zone, or of birthday, tells the modules in the same transaction, so
 * their reminders follow it (0025, 0020).
 */
export class UpdateProfile {
  readonly #members: MemberRepository;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;
  readonly #family: Pick<FamilyProfile, "isKnownTimeZone">;
  readonly #timeZonesChanged: MemberTimeZonesChanged;
  readonly #profilesChanged: MemberProfilesChanged;
  readonly #membersChanged: MembersChangedPublisher;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
    readonly family: Pick<FamilyProfile, "isKnownTimeZone">;
    readonly timeZonesChanged: MemberTimeZonesChanged;
    readonly profilesChanged: MemberProfilesChanged;
    readonly membersChanged: MembersChangedPublisher;
  }) {
    this.#members = dependencies.members;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
    this.#family = dependencies.family;
    this.#timeZonesChanged = dependencies.timeZonesChanged;
    this.#profilesChanged = dependencies.profilesChanged;
    this.#membersChanged = dependencies.membersChanged;
  }

  /** Answers the member as they are now; a change to what they have already records nothing. */
  execute(actor: Actor, memberId: string, change: ProfileChange, origin: AuditOrigin): Member {
    const updated = this.#transactions.run(() => {
      const member = memberToManage(this.#members, actor, memberId, mayManageProfile);
      const ownFieldChanged = change.language !== undefined || change.timeZone !== undefined;
      if (ownFieldChanged && member.id !== actor.memberId) throw new NotAllowed();
      const update = this.#changedFields(member, change);
      const fields = profileFields.filter((field) =>
        field === "colour"
          ? update.colour !== undefined || update.customColour !== undefined
          : update[field] !== undefined,
      );
      if (fields.length === 0) return { member, fields };

      this.#members.updateProfile(member.familyId, member.id, update);
      if (update.timeZone !== undefined) {
        this.#timeZonesChanged.changed(member.familyId, [member.id]);
      }
      // Set only when it differs from the member's, so a birthday sent unchanged tells nobody.
      if (update.birthday !== undefined) {
        this.#profilesChanged.changed(member.familyId, [member.id]);
      }
      this.#audit.record({
        type: "member.profile-changed",
        details: {
          fields,
          ...(update.username === undefined
            ? {}
            : { username: { before: member.username, after: update.username } }),
        },
        actor: { kind: "member", memberId: actor.memberId },
        targetMemberId: member.id,
        outcome: "succeeded",
        origin,
      });
      return { member: { ...member, ...update }, fields };
    });
    if (updated.fields.some((field) => listedFields.includes(field))) {
      this.#membersChanged.membersChanged(updated.member.familyId);
    }
    return updated.member;
  }

  /** The fields the change sets to something else than the member has, checked and normalized. */
  #changedFields(member: Member, change: ProfileChange): ProfileUpdate {
    const update: {
      -readonly [Field in keyof ProfileUpdate]: ProfileUpdate[Field];
    } = {};
    if (change.displayName !== undefined) {
      const displayName = normalizeDisplayName(change.displayName);
      if (displayName !== member.displayName) update.displayName = displayName;
    }
    if (change.username !== undefined) {
      const username = normalizeUsername(change.username);
      if (username !== member.username) update.username = username;
    }
    if (change.language !== undefined && change.language !== member.language) {
      update.language = change.language;
    }
    if (change.timeZone !== undefined && change.timeZone !== member.timeZone) {
      if (change.timeZone !== null && !this.#family.isKnownTimeZone(change.timeZone)) {
        throw new InvalidMemberDetails("The time zone isn't one the server knows.");
      }
      update.timeZone = change.timeZone;
    }
    if (change.colour !== undefined && change.colour !== member.colour) {
      update.colour = change.colour;
    }
    // Choosing one of the eight drops a custom colour, so the change shows even when it comes
    // from an app that knows only the eight (docs/design-system/decisions/0007-member-colours.md).
    const customColour =
      change.customColour === undefined && change.colour !== undefined ? null : change.customColour;
    if (customColour !== undefined && customColour !== member.customColour) {
      update.customColour = customColour;
    }
    if (change.birthday !== undefined) {
      const birthday =
        change.birthday === null ? null : checkedBirthday(change.birthday, this.#clock.now());
      if (!sameBirthday(birthday, member.birthday)) update.birthday = birthday;
    }
    return update;
  }
}

function sameBirthday(a: Birthday | null, b: Birthday | null): boolean {
  if (a === null || b === null) return a === b;
  return a.day === b.day && a.month === b.month && a.year === b.year;
}
