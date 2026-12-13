import type { Language } from "@nothomealone/translations";
import { NotAllowed } from "../domain/errors.ts";
import { normalizeDisplayName, normalizeUsername, type Member } from "../domain/member.ts";
import {
  checkedBirthday,
  mayManageProfile,
  type Birthday,
  type MemberColour,
} from "../domain/profile.ts";
import type { AuditOrigin, AuditRecorder, ProfileField } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository, ProfileUpdate } from "../ports/member-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { memberToManage, type Actor } from "./actor.ts";

/** In the order an audit entry names them. */
const profileFields: readonly ProfileField[] = [
  "displayName",
  "username",
  "language",
  "colour",
  "birthday",
];

/** The profile fields to change; each one left out stays as it is. */
export interface ProfileChange {
  readonly displayName?: string | undefined;
  readonly username?: string | undefined;
  /** The member's own alone; null follows the instance's default language. */
  readonly language?: Language | null | undefined;
  readonly colour?: MemberColour | undefined;
  /** Null removes it. */
  readonly birthday?: Birthday | null | undefined;
}

/**
 * Changes a profile's display name, username, language, colour or birthday
 * (docs/accounts-and-access/decisions/0013-profile-and-avatar.md): the member's own, or one they
 * manage (0012), whose language stays theirs. One audit entry names the fields that changed.
 */
export class UpdateProfile {
  readonly #members: MemberRepository;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
  }) {
    this.#members = dependencies.members;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
  }

  /** Answers the member as they are now; a change to what they have already records nothing. */
  execute(actor: Actor, memberId: string, change: ProfileChange, origin: AuditOrigin): Member {
    return this.#transactions.run(() => {
      const member = memberToManage(this.#members, actor, memberId, mayManageProfile);
      if (change.language !== undefined && member.id !== actor.memberId) throw new NotAllowed();
      const update = this.#changedFields(member, change);
      const fields = profileFields.filter((field) => update[field] !== undefined);
      if (fields.length === 0) return member;

      this.#members.updateProfile(member.familyId, member.id, update);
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
      return { ...member, ...update };
    });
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
    if (change.colour !== undefined && change.colour !== member.colour) {
      update.colour = change.colour;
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
